// Cliente de Supabase con la service role key: solo existe en el servidor (funciones de Vercel).
// Variables: SUPABASE_URL (o VITE_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL) y SUPABASE_SERVICE_ROLE_KEY.
import { createClient } from '@supabase/supabase-js';

let cliente = null;

export const supabaseAdmin = () => {
  if (cliente) return cliente;
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  cliente = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cliente;
};

/** Usuario de Supabase que hace la llamada (header Authorization: Bearer <access_token>), o null. */
export const usuarioDeRequest = async (req, admin = supabaseAdmin()) => {
  const auth = req.headers?.authorization || req.headers?.Authorization || '';
  const token = String(auth).replace(/^Bearer\s+/i, '').trim();
  if (!token || !admin) return null;
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error) return null;
    return data?.user || null;
  } catch {
    return null;
  }
};

export const leerBody = (req) => {
  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body || '{}'); } catch { body = {}; }
  }
  return body && typeof body === 'object' ? body : {};
};
