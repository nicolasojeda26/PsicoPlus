// Función de Vercel: POST /api/promo { code } → { ok, code, dias, descripcion }
import { validarCodigo } from '../server/promo.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Usá POST.' });
    return;
  }
  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }
  const r = validarCodigo(body.code);
  res.status(r.ok ? 200 : 400).json(r);
}
