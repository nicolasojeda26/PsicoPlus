import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { firmaValida, evaluarPago, armarPreferencia, leerReferencia } from '../server/mercadopago.js';
import { nuevoVencimiento } from '../server/subscriptions.js';
import { procesarNotificacion } from '../api/mp/webhook.js';

const UID = '3f2c1a9e-1234-4abc-9def-0123456789ab';
const DIA = 86400000;

test('vencimiento: suma días desde hoy o desde lo que le quedaba', () => {
  const hoy = new Date('2026-12-14T12:00:00Z');
  assert.equal(nuevoVencimiento(null, 31, hoy), new Date(hoy.getTime() + 31 * DIA).toISOString());
  const vigente = { plan: 'pro', expira_en: '2027-01-10T12:00:00Z' };
  assert.equal(nuevoVencimiento(vigente, 31, hoy), new Date(Date.parse('2027-01-10T12:00:00Z') + 31 * DIA).toISOString());
  const vencido = { plan: 'pro', expira_en: '2026-11-01T00:00:00Z' };
  assert.equal(nuevoVencimiento(vencido, 31, hoy), new Date(hoy.getTime() + 31 * DIA).toISOString());
  assert.equal(nuevoVencimiento({ plan: 'pro', expira_en: null }, 31, hoy), null);
});

test('preferencia: monto del plan, referencia y URLs de vuelta', () => {
  const p = armarPreferencia({ userId: UID, email: 'a@b.com', plan: 'annual', base: 'https://psicoplus.app' });
  assert.equal(p.items[0].unit_price, 60000);
  assert.equal(p.items[0].currency_id, 'ARS');
  assert.deepEqual(leerReferencia(p.external_reference), { userId: UID, plan: 'annual' });
  assert.equal(p.notification_url, 'https://psicoplus.app/api/mp/webhook');
  assert.equal(p.back_urls.success, 'https://psicoplus.app/?pago=ok');
});

test('pago: solo activa aprobado, en ARS y por el monto completo', () => {
  const ref = `${UID}|monthly|abc`;
  assert.deepEqual(evaluarPago({ status: 'approved', currency_id: 'ARS', transaction_amount: 8000, external_reference: ref }),
    { userId: UID, plan: 'monthly', dias: 31, monto: 8000 });
  assert.ok(evaluarPago({ status: 'pending', currency_id: 'ARS', transaction_amount: 8000, external_reference: ref }).error);
  assert.ok(evaluarPago({ status: 'approved', currency_id: 'ARS', transaction_amount: 100, external_reference: ref }).error);
  assert.ok(evaluarPago({ status: 'approved', currency_id: 'USD', transaction_amount: 8000, external_reference: ref }).error);
  assert.ok(evaluarPago({ status: 'approved', currency_id: 'ARS', transaction_amount: 8000, external_reference: 'x|monthly' }).error);
});

test('firma del webhook (HMAC de Mercado Pago)', () => {
  const secret = 's3cr3t'; const ts = '1700000000'; const reqId = 'req-1'; const dataId = '123';
  const v1 = crypto.createHmac('sha256', secret).update(`id:${dataId};request-id:${reqId};ts:${ts};`).digest('hex');
  assert.equal(firmaValida({ xSignature: `ts=${ts},v1=${v1}`, xRequestId: reqId, dataId, secret }), true);
  assert.equal(firmaValida({ xSignature: `ts=${ts},v1=${'0'.repeat(64)}`, xRequestId: reqId, dataId, secret }), false);
  assert.equal(firmaValida({ xSignature: '', xRequestId: reqId, dataId, secret }), false);
});

// Supabase falso en memoria, suficiente para el webhook.
const adminFalso = () => {
  const tablas = { pagos_mp: [], subscriptions: [] };
  const desde = (t) => {
    const filtros = [];
    const q = {
      insert: async (fila) => {
        if (t === 'pagos_mp' && tablas.pagos_mp.some(p => p.payment_id === fila.payment_id)) return { error: { code: '23505' } };
        tablas[t].push(fila); return { error: null };
      },
      upsert: async (fila) => {
        tablas[t] = tablas[t].filter(f => f.user_id !== fila.user_id); tablas[t].push(fila); return { error: null };
      },
      select: () => q,
      delete: () => q,
      eq: (k, v) => { filtros.push([k, v]); return q; },
      maybeSingle: async () => ({ data: tablas[t].find(f => filtros.every(([k, v]) => f[k] === v)) || null, error: null }),
    };
    return q;
  };
  return { tablas, from: desde };
};

test('webhook: activa PRO una sola vez por pago', async () => {
  const admin = adminFalso();
  const pago = { id: 987, status: 'approved', currency_id: 'ARS', transaction_amount: 60000, external_reference: `${UID}|annual|n` };
  const deps = { admin, obtenerPago: async () => pago, secret: '' };
  const req = { query: { type: 'payment', 'data.id': '987' }, headers: {} };
  assert.equal((await procesarNotificacion(req, deps)).info, 'activado');
  assert.equal(admin.tablas.subscriptions[0].plan, 'pro');
  assert.equal(admin.tablas.subscriptions[0].user_id, UID);
  assert.equal((await procesarNotificacion(req, deps)).info, 'ya acreditado');
  assert.equal(admin.tablas.pagos_mp.length, 1);
});

test('webhook: ignora otros eventos y rechaza firma inválida', async () => {
  const deps = { admin: adminFalso(), obtenerPago: async () => { throw new Error('no debería consultarse'); }, secret: 'x' };
  assert.equal((await procesarNotificacion({ query: { type: 'merchant_order', id: '1' } }, deps)).info, 'ignorada');
  const r = await procesarNotificacion({ query: { type: 'payment', 'data.id': '1' }, headers: { 'x-signature': 'ts=1,v1=abc' } }, deps);
  assert.equal(r.status, 401);
});

test('webhook: pago pendiente no activa', async () => {
  const admin = adminFalso();
  const deps = { admin, obtenerPago: async () => ({ id: 5, status: 'pending' }), secret: '' };
  const r = await procesarNotificacion({ query: { type: 'payment', 'data.id': '5' }, headers: {} }, deps);
  assert.match(r.info, /sin activar/);
  assert.equal(admin.tablas.subscriptions.length, 0);
});
