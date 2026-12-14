// Reglas para combinar los datos clínicos del navegador con los de la nube.
// Sin dependencias, para poder probarlas con node --test.

export const COLECCIONES_CLINICAS = ['pacientes', 'turnos', 'facturas', 'liquidaciones'];

const firma = (item) => {
  try { return JSON.stringify(item); } catch { return ''; }
};

/**
 * Une dos listas por id. Se usa solo cuando las dos copias cambiaron desde la última sincronización
 * (p. ej. se trabajó sin conexión en un dispositivo mientras otro guardaba en la nube).
 * - Lo que está en una sola copia se conserva (no se pierde trabajo).
 * - Si el mismo registro cambió en las dos, gana la copia local (la que la persona está viendo).
 * - Orden: primero los de la nube, después los nuevos locales en su orden original.
 */
export const unirPorId = (local = [], remota = []) => {
  const porId = new Map();
  for (const item of remota) if (item?.id != null) porId.set(item.id, item);
  const nuevos = [];
  for (const item of local) {
    if (item?.id == null) continue;
    if (porId.has(item.id)) porId.set(item.id, item);
    else nuevos.push(item);
  }
  return [...nuevos, ...porId.values()];
};

// Supabase devuelve las fechas con otro formato ("+00:00", microsegundos): se comparan como instantes.
export const mismoInstante = (a, b) => {
  const ta = Date.parse(a); const tb = Date.parse(b);
  return a === b || (Number.isFinite(ta) && ta === tb);
};

/**
 * Decide qué hacer con una colección al sincronizar.
 * meta: { sucio, remotaVista } — sucio: hay cambios locales sin subir; remotaVista: updated_at de la
 * nube la última vez que se sincronizó.
 * Devuelve { accion: 'subir' | 'bajar' | 'unir' | 'nada', datos }.
 */
export const decidirSync = ({ local, remota, remotaUpdatedAt, meta = {} }) => {
  const hayRemota = Array.isArray(remota);
  if (!hayRemota) return { accion: Array.isArray(local) ? 'subir' : 'nada', datos: local };
  // Este navegador nunca sincronizó la colección pero tiene datos (p. ej. se usaba solo en este
  // dispositivo antes de la nube): se unen con los de la nube en vez de pisar unos con otros.
  const nuncaSincronizado = !meta.remotaVista;
  if (nuncaSincronizado && Array.isArray(local) && local.length) {
    return firma(local) === firma(remota) ? { accion: 'nada', datos: remota } : { accion: 'unir', datos: unirPorId(local, remota) };
  }
  if (!meta.sucio) {
    return firma(local) === firma(remota) ? { accion: 'nada', datos: remota } : { accion: 'bajar', datos: remota };
  }
  if (!meta.remotaVista || mismoInstante(meta.remotaVista, remotaUpdatedAt)) return { accion: 'subir', datos: local };
  return { accion: 'unir', datos: unirPorId(local, remota) };
};
