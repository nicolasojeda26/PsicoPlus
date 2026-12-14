// Cobro de PsicoPlus PRO con Mercado Pago (Checkout Pro).
// Variables en Vercel:
//   MP_ACCESS_TOKEN     token de producción (APP_USR-...) de la cuenta que cobra
//   MP_WEBHOOK_SECRET   clave secreta de las notificaciones (Tus integraciones → Webhooks)
//   SITE_URL            dominio público, p. ej. https://psicoplus.com.ar (opcional: se deduce del request)
import crypto from 'node:crypto';
import { PRO_PRICING } from '../shared/pricing.js';

const MP_API = 'https://api.mercadopago.com';

export const PLANES_MP = {
  monthly: { ...PRO_PRICING.monthly, titulo: 'PsicoPlus PRO — 1 mes' },
  annual: { ...PRO_PRICING.annual, titulo: 'PsicoPlus PRO — 1 año' },
};

export const siteUrl = (req) => {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost:5173';
  const proto = req.headers?.['x-forwarded-proto'] || (String(host).startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
};

/** external_reference: "<userId>|<plan>|<nonce>". */
export const armarReferencia = (userId, plan) => `${userId}|${plan}|${crypto.randomBytes(6).toString('hex')}`;

export const leerReferencia = (ref) => {
  const [userId, plan] = String(ref || '').split('|');
  if (!/^[0-9a-f-]{36}$/i.test(userId || '') || !PLANES_MP[plan]) return null;
  return { userId, plan };
};

/** Arma la preferencia de Checkout Pro. */
export const armarPreferencia = ({ userId, email, plan, base }) => {
  const p = PLANES_MP[plan];
  return {
    items: [{ id: `psicoplus-pro-${plan}`, title: p.titulo, quantity: 1, unit_price: p.total, currency_id: 'ARS' }],
    payer: email ? { email } : undefined,
    external_reference: armarReferencia(userId, plan),
    metadata: { user_id: userId, plan },
    back_urls: {
      success: `${base}/?pago=ok`,
      pending: `${base}/?pago=pendiente`,
      failure: `${base}/?pago=error`,
    },
    auto_return: 'approved',
    notification_url: `${base}/api/mp/webhook`,
    statement_descriptor: 'PSICOPLUS',
  };
};

export const crearPreferencia = async (preferencia, token = process.env.MP_ACCESS_TOKEN, fetchFn = fetch) => {
  const res = await fetchFn(`${MP_API}/checkout/preferences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(preferencia),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `Mercado Pago respondió ${res.status}`);
  return data;
};

export const obtenerPago = async (paymentId, token = process.env.MP_ACCESS_TOKEN, fetchFn = fetch) => {
  const res = await fetchFn(`${MP_API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `Mercado Pago respondió ${res.status}`);
  return data;
};

/**
 * Verifica la firma x-signature de la notificación (HMAC-SHA256 de
 * "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" con el secreto del webhook).
 */
export const firmaValida = ({ xSignature, xRequestId, dataId, secret }) => {
  if (!secret) return true; // sin secreto configurado no se puede verificar (igual se consulta el pago a MP)
  const partes = Object.fromEntries(String(xSignature || '').split(',').map((p) => p.trim().split('=').map((x) => x.trim())));
  if (!partes.ts || !partes.v1) return false;
  let manifest = '';
  if (dataId) manifest += `id:${String(dataId).toLowerCase()};`;
  if (xRequestId) manifest += `request-id:${xRequestId};`;
  manifest += `ts:${partes.ts};`;
  const esperado = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(esperado);
  const b = Buffer.from(String(partes.v1));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * ¿El pago habilita PRO? Devuelve { userId, plan, dias } o { error }.
 * Se exige: aprobado, en pesos, por al menos el precio del plan y con referencia válida.
 */
export const evaluarPago = (pago) => {
  if (!pago || pago.status !== 'approved') return { error: `estado ${pago?.status || 'desconocido'}` };
  const ref = leerReferencia(pago.external_reference);
  if (!ref) return { error: 'referencia inválida' };
  const plan = PLANES_MP[ref.plan];
  if (pago.currency_id !== 'ARS') return { error: 'moneda distinta de ARS' };
  if (!(Number(pago.transaction_amount) >= plan.total)) return { error: 'monto menor al precio' };
  return { userId: ref.userId, plan: ref.plan, dias: plan.dias, monto: Number(pago.transaction_amount) };
};
