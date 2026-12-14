// Plan PRO guardado en la tabla public.subscriptions (solo la escribe el servidor).

const DIA = 86400000;

/**
 * Nueva fecha de vencimiento al sumar `dias` de PRO. Si todavía le quedaban días, se suman al
 * final (no se pierden). Un PRO sin vencimiento (acceso permanente) queda igual.
 */
export const nuevoVencimiento = (actual, dias, ahora = new Date()) => {
  if (actual?.plan === 'pro' && !actual.expira_en) return null;
  const vigente = actual?.plan === 'pro' && actual.expira_en && new Date(actual.expira_en) > ahora;
  const base = vigente ? new Date(actual.expira_en) : ahora;
  return new Date(base.getTime() + dias * DIA).toISOString();
};

export const leerSuscripcion = async (admin, userId) => {
  const { data, error } = await admin.from('subscriptions').select('*').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data;
};

/** Suma días de PRO a la cuenta. Devuelve la fila guardada. */
export const activarPro = async (admin, userId, { dias, descripcion, fuente }, ahora = new Date()) => {
  const actual = await leerSuscripcion(admin, userId);
  const fila = {
    user_id: userId,
    plan: 'pro',
    expira_en: nuevoVencimiento(actual, dias, ahora),
    descripcion,
    fuente,
    updated_at: ahora.toISOString(),
  };
  const { error } = await admin.from('subscriptions').upsert(fila, { onConflict: 'user_id' });
  if (error) throw error;
  return fila;
};

/** Formato que usa la app ({ plan, expiraEn, descripcion, ... }). */
export const aFormatoApp = (fila) => (fila ? {
  plan: fila.plan,
  expiraEn: fila.expira_en,
  descripcion: fila.descripcion,
  fuente: fila.fuente,
  fechaActivacion: fila.updated_at,
} : null);
