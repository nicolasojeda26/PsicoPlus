import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarCodigo } from '../server/promo.js';
import handler from '../api/promo.js';

test('valida códigos sin importar mayúsculas ni espacios', () => {
  const r = validarCodigo('  colegiopsico ');
  assert.equal(r.ok, true);
  assert.equal(r.dias, 180);
});

test('rechaza códigos inexistentes o vacíos', () => {
  assert.equal(validarCodigo('NOEXISTE').ok, false);
  assert.equal(validarCodigo('').ok, false);
});

test('PROMO_CODES reemplaza la lista por defecto', () => {
  process.env.PROMO_CODES = JSON.stringify({ NUEVO: { dias: 10, descripcion: 'x' } });
  try {
    assert.equal(validarCodigo('NUEVO').dias, 10);
    assert.equal(validarCodigo('DEMOPRO').ok, false);
  } finally {
    delete process.env.PROMO_CODES;
  }
});

test('el endpoint solo acepta POST', async () => {
  let status; let body;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(o) { body = o; } };
  await handler({ method: 'GET' }, res);
  assert.equal(status, 405);
  await handler({ method: 'POST', body: { code: 'DEMOPRO' } }, res);
  assert.equal(status, 200);
  assert.equal(body.dias, 30);
});

test('con sesión: activa PRO en el servidor y no deja reusar el código', async () => {
  const usos = new Set(); const subs = new Map();
  const admin = {
    auth: { getUser: async (t) => (t === 'tok' ? { data: { user: { id: 'u1' } }, error: null } : { data: null, error: { message: 'x' } }) },
    from: (t) => {
      const filtros = [];
      const q = {
        insert: async (f) => { const k = `${f.user_id}:${f.code}`; if (usos.has(k)) return { error: { code: '23505' } }; usos.add(k); return { error: null }; },
        upsert: async (f) => { subs.set(f.user_id, f); return { error: null }; },
        select: () => q, delete: () => q,
        eq: (k, v) => { filtros.push([k, v]); return q; },
        maybeSingle: async () => ({ data: t === 'subscriptions' ? subs.get(filtros[0]?.[1]) || null : null, error: null }),
      };
      return q;
    },
  };
  let status; let body;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(o) { body = o; } };
  const req = { method: 'POST', headers: { authorization: 'Bearer tok' }, body: { code: 'DEMOPRO' } };
  await handler(req, res, { admin });
  assert.equal(status, 200);
  assert.equal(body.servidor, true);
  assert.equal(body.subscription.plan, 'pro');
  assert.equal(subs.get('u1').plan, 'pro');
  await handler(req, res, { admin });
  assert.equal(status, 400);
  assert.match(body.error, /Ya usaste/);
});
