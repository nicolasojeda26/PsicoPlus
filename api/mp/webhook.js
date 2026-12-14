// POST /api/mp/webhook — notificaciones de Mercado Pago.
// Nunca se confía en el contenido de la notificación: se consulta el pago a la API de Mercado Pago
// y, si está aprobado y el monto corresponde, se activa PRO (una sola vez por pago).
import { supabaseAdmin, leerBody } from '../../server/supabaseAdmin.js';
import { firmaValida, obtenerPago, evaluarPago } from '../../server/mercadopago.js';
import { activarPro } from '../../server/subscriptions.js';

export const procesarNotificacion = async ({ query = {}, body = {}, headers = {} }, deps = {}) => {
  const admin = deps.admin ?? supabaseAdmin();
  const traerPago = deps.obtenerPago ?? obtenerPago;
  const secret = deps.secret ?? process.env.MP_WEBHOOK_SECRET;

  const tipo = query.type || query.topic || body.type || body.topic;
  const dataId = query['data.id'] || query.id || body?.data?.id;
  if (tipo !== 'payment' || !dataId) return { status: 200, info: 'ignorada' };

  if (!firmaValida({ xSignature: headers['x-signature'], xRequestId: headers['x-request-id'], dataId, secret })) {
    return { status: 401, info: 'firma inválida' };
  }
  if (!admin) return { status: 500, info: 'servidor sin configurar' };

  const pago = await traerPago(dataId);
  const r = evaluarPago(pago);
  if (r.error) return { status: 200, info: `sin activar: ${r.error}` };

  const { error: dupError } = await admin.from('pagos_mp').insert({
    payment_id: String(pago.id), user_id: r.userId, plan: r.plan, monto: r.monto, estado: pago.status,
  });
  if (dupError) {
    if (dupError.code === '23505') return { status: 200, info: 'ya acreditado' };
    throw dupError;
  }
  try {
    await activarPro(admin, r.userId, {
      dias: r.dias,
      descripcion: r.plan === 'annual' ? 'PsicoPlus PRO anual (Mercado Pago)' : 'PsicoPlus PRO mensual (Mercado Pago)',
      fuente: `mp:${pago.id}`,
    });
  } catch (error) {
    // Se libera el pago para que el reintento de Mercado Pago lo vuelva a procesar.
    await admin.from('pagos_mp').delete().eq('payment_id', String(pago.id));
    throw error;
  }
  return { status: 200, info: 'activado' };
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false });
    return;
  }
  try {
    const r = await procesarNotificacion({ query: req.query || {}, body: leerBody(req), headers: req.headers || {} });
    res.status(r.status).json({ ok: r.status === 200, info: r.info });
  } catch (error) {
    console.error('Webhook de Mercado Pago:', error);
    // 500 → Mercado Pago reintenta más tarde.
    res.status(500).json({ ok: false });
  }
}
