// Función de Vercel: POST /api/promo { code }  (header Authorization: Bearer <token de Supabase>)
// Con sesión: valida el código, lo registra (una vez por cuenta) y activa PRO en la tabla subscriptions.
// Sin servidor configurado o sin sesión en la nube: solo valida (la app lo guarda en el navegador).
import { validarCodigo } from '../server/promo.js';
import { supabaseAdmin, usuarioDeRequest, leerBody } from '../server/supabaseAdmin.js';
import { activarPro, aFormatoApp } from '../server/subscriptions.js';

export default async function handler(req, res, deps = {}) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Usá POST.' });
    return;
  }
  const r = validarCodigo(leerBody(req).code);
  if (!r.ok) {
    res.status(400).json(r);
    return;
  }

  const admin = deps.admin ?? supabaseAdmin();
  const user = admin ? await usuarioDeRequest(req, admin) : null;
  if (!user) {
    res.status(200).json({ ...r, servidor: false });
    return;
  }

  try {
    const { error: usoError } = await admin.from('promo_usos').insert({ user_id: user.id, code: r.code });
    if (usoError) {
      if (usoError.code === '23505') {
        res.status(400).json({ ok: false, error: 'Ya usaste este código en tu cuenta.' });
        return;
      }
      throw usoError;
    }
    let fila;
    try {
      fila = await activarPro(admin, user.id, { dias: r.dias, descripcion: r.descripcion, fuente: `codigo:${r.code}` });
    } catch (error) {
      // Si no se pudo activar, el código queda libre para reintentar.
      await admin.from('promo_usos').delete().eq('user_id', user.id).eq('code', r.code);
      throw error;
    }
    res.status(200).json({ ...r, servidor: true, subscription: aFormatoApp(fila) });
  } catch (error) {
    console.error('No se pudo activar el código:', error);
    res.status(500).json({ ok: false, error: 'No pudimos activar el código. Intentá de nuevo en unos minutos.' });
  }
}
