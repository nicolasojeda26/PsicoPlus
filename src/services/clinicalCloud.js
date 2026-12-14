// Historias clínicas en la nube: pacientes, turnos, facturas y liquidaciones de cada cuenta se
// guardan en la tabla public.clinical_data de Supabase (una fila por colección, solo visible para
// el dueño de la cuenta). El navegador sigue teniendo una copia, así la app funciona sin conexión;
// al volver la conexión se sube lo pendiente.

import { supabase } from '../lib/supabase';
import { nsKey } from './storage';
import { COLECCIONES_CLINICAS } from '../lib/clinicalMerge';

const TABLE = 'clinical_data';
const META_KEY = 'psicoplus_clinical_sync_v1';

// ---------- Estado de sincronización (por cuenta, en el navegador) ----------
// { [coleccion]: { sucio: bool, remotaVista: updated_at } }

export const leerMeta = () => {
  try {
    return JSON.parse(localStorage.getItem(nsKey(META_KEY))) || {};
  } catch {
    return {};
  }
};

const guardarMeta = (meta) => {
  try { localStorage.setItem(nsKey(META_KEY), JSON.stringify(meta)); } catch { /* sin espacio: se reintenta */ }
};

export const marcarSucio = (coleccion) => {
  const meta = leerMeta();
  meta[coleccion] = { ...(meta[coleccion] || {}), sucio: true };
  guardarMeta(meta);
};

export const marcarSincronizado = (coleccion, updatedAt) => {
  const meta = leerMeta();
  meta[coleccion] = { sucio: false, remotaVista: updatedAt };
  guardarMeta(meta);
};

export const hayPendientes = () => Object.values(leerMeta()).some((m) => m?.sucio);

// ---------- Lectura y escritura en Supabase ----------

// Si todavía no se corrió la migración 20261214_nube_y_pagos.sql, la tabla no existe: la app sigue
// funcionando solo con el navegador, como antes, y sube todo cuando la tabla aparece.
const tablaInexistente = (error) =>
  ['PGRST205', '42P01'].includes(error?.code) || /does not exist|could not find the table/i.test(error?.message || '');

const usuarioNube = async () => {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session?.user || null;
};

/** { ok, data: { pacientes: { data, updatedAt } | undefined, ... } } */
export const cargarClinico = async () => {
  const user = await usuarioNube();
  if (!user) return { ok: false, reason: 'no-session' };
  try {
    const { data, error } = await supabase.from(TABLE).select('coleccion, data, updated_at').eq('user_id', user.id);
    if (error) return { ok: false, reason: tablaInexistente(error) ? 'no-table' : 'error', error };
    const porColeccion = {};
    for (const fila of data || []) {
      if (COLECCIONES_CLINICAS.includes(fila.coleccion)) {
        porColeccion[fila.coleccion] = { data: Array.isArray(fila.data) ? fila.data : [], updatedAt: fila.updated_at };
      }
    }
    return { ok: true, data: porColeccion };
  } catch (error) {
    return { ok: false, reason: 'error', error };
  }
};

const subir = async (coleccion, lista) => {
  const user = await usuarioNube();
  if (!user) return { ok: false, reason: 'no-session' };
  try {
    const updatedAt = new Date().toISOString();
    const { error } = await supabase
      .from(TABLE)
      .upsert({ user_id: user.id, coleccion, data: lista, updated_at: updatedAt }, { onConflict: 'user_id,coleccion' });
    if (error) return { ok: false, reason: 'error', error };
    marcarSincronizado(coleccion, updatedAt);
    return { ok: true, updatedAt };
  } catch (error) {
    return { ok: false, reason: 'error', error };
  }
};

// Las subidas se encolan para que dos guardados seguidos no lleguen desordenados.
let cola = Promise.resolve();

export const guardarClinico = (coleccion, lista) => {
  if (!COLECCIONES_CLINICAS.includes(coleccion) || !Array.isArray(lista)) {
    return Promise.resolve({ ok: false, reason: 'invalid' });
  }
  const tarea = cola.then(() => subir(coleccion, lista));
  cola = tarea.catch(() => {});
  return tarea;
};
