// POST /api/mp/checkout { plan: 'monthly' | 'annual' }  (Authorization: Bearer <token de Supabase>)
// → { ok, url }  Link de Checkout Pro de Mercado Pago para pagar PRO.
import { supabaseAdmin, usuarioDeRequest, leerBody } from '../../server/supabaseAdmin.js';
import { PLANES_MP, armarPreferencia, crearPreferencia, siteUrl } from '../../server/mercadopago.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Usá POST.' });
    return;
  }
  if (!process.env.MP_ACCESS_TOKEN || !supabaseAdmin()) {
    res.status(503).json({ ok: false, error: 'El pago con Mercado Pago todavía no está habilitado. Podés pagar por transferencia.' });
    return;
  }
  const user = await usuarioDeRequest(req);
  if (!user) {
    res.status(401).json({ ok: false, error: 'Iniciá sesión con tu cuenta para pagar.' });
    return;
  }
  const plan = leerBody(req).plan;
  if (!PLANES_MP[plan]) {
    res.status(400).json({ ok: false, error: 'Plan inválido.' });
    return;
  }
  try {
    const pref = await crearPreferencia(armarPreferencia({ userId: user.id, email: user.email, plan, base: siteUrl(req) }));
    res.status(200).json({ ok: true, url: pref.init_point });
  } catch (error) {
    console.error('Mercado Pago: no se pudo crear la preferencia', error);
    res.status(502).json({ ok: false, error: 'No pudimos conectar con Mercado Pago. Intentá de nuevo en unos minutos.' });
  }
}
