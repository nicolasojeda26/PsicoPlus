// Servicio de gestión de suscripción y límites para PsicoPlus
import { nsKey, SUBSCRIPTION_KEY } from './storage';
import { supabase } from '../lib/supabase';
import { PRO_PRICING as PRECIOS } from '../../shared/pricing.js';

export const PLANS = {
  FREE: 'free',
  PRO: 'pro',
};

export const PLAN_LIMITS = {
  [PLANS.FREE]: {
    maxPacientes: 15,
    maxSedes: 1,
    permitirLiquidacionMasiva: false,
    permitirReportesAvanzados: false,
    permitirPortalPersonalizado: false,
    permitirInformesClinicosPDF: false,
    permitirExportacionExcel: false,
    nombre: 'Plan Inicial (Gratuito)',
    precioMensual: 0,
    precioAnual: 0,
  },
  [PLANS.PRO]: {
    maxPacientes: Infinity,
    maxSedes: Infinity,
    permitirLiquidacionMasiva: true,
    permitirReportesAvanzados: true,
    permitirPortalPersonalizado: true,
    permitirInformesClinicosPDF: true,
    permitirExportacionExcel: true,
    nombre: 'Plan PRO Ilimitado',
    precioMensual: 8000, // ARS por mes
    precioAnual: 60000, // ARS por año (equivale a $5.000/mes)
  }
};

/** Precios PRO (ARS): se definen en shared/pricing.js (los usa también el cobro con Mercado Pago). */
export const PRO_PRICING = PRECIOS;
export const ANNUAL_SAVINGS = PRO_PRICING.monthly.perMonth * 12 - PRO_PRICING.annual.total; // 36.000
export const ANNUAL_DISCOUNT_PCT = Math.floor((ANNUAL_SAVINGS / (PRO_PRICING.monthly.perMonth * 12)) * 100); // 37

/** Datos de cobro (transferencia a Mercado Pago). */
export const PAYMENT_INFO = {
  provider: 'Mercado Pago',
  alias: 'nico.adolfo.mp',
  cvu: '0000003100004965726450',
  // WhatsApp donde se reciben los comprobantes (formato internacional, sin +): 379 402-1813.
  whatsapp: '5493794021813',
};

export const formatARS = (n) => `$${Number(n || 0).toLocaleString('es-AR')}`;

/** Suscripción permanente para cuentas con acceso total (user.fullAccess). */
export const FULL_ACCESS_SUBSCRIPTION = {
  plan: PLANS.PRO,
  descripcion: 'Acceso total (cuenta habilitada)',
  codigoAplicado: null,
  expiraEn: null,
};

/** Devuelve la suscripción que corresponde al usuario actual. */
export const getEffectiveSubscription = (user, storedSubscription) =>
  user?.fullAccess ? FULL_ACCESS_SUBSCRIPTION : storedSubscription;


export const getSubscriptionData = () => {
  try {
    const data = JSON.parse(localStorage.getItem(nsKey(SUBSCRIPTION_KEY)));
    if (data && data.plan) {
      // Check expiry if any
      if (data.expiraEn && new Date(data.expiraEn) < new Date()) {
        return { plan: PLANS.FREE, motivoExpiracion: 'Tu suscripción PRO ha expirado.' };
      }
      return data;
    }
  } catch (e) {
    console.error('Error al leer suscripción:', e);
  }

  // Default is FREE plan
  return {
    plan: PLANS.FREE,
    fechaInicio: new Date().toISOString(),
    codigoAplicado: null,
  };
};

export const saveSubscriptionData = (data) => {
  try {
    localStorage.setItem(nsKey(SUBSCRIPTION_KEY), JSON.stringify(data));
  } catch (e) {
    console.error('Error al guardar suscripción:', e);
  }
};

// ---------- Plan guardado en el servidor ----------
// Con sesión en la nube, el plan sale de la tabla public.subscriptions, que solo escribe el
// servidor (códigos y pagos). Lo que se guarda en el navegador es solo una copia.

const tokenNube = async () => {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
};

const headersConSesion = async () => {
  const token = await tokenNube();
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
};

/** Fila de la tabla subscriptions en formato de la app. { ok, subscription } (subscription null = plan gratuito). */
export const loadServerSubscription = async () => {
  if (!supabase) return { ok: false, reason: 'no-config' };
  try {
    const { data: sesion } = await supabase.auth.getSession();
    const user = sesion?.session?.user;
    if (!user) return { ok: false, reason: 'no-session' };
    const { data, error } = await supabase.from('subscriptions').select('*').eq('user_id', user.id).maybeSingle();
    if (error) return { ok: false, reason: 'error', error };
    if (!data || data.plan !== PLANS.PRO) return { ok: true, subscription: { plan: PLANS.FREE } };
    return {
      ok: true,
      subscription: {
        plan: PLANS.PRO,
        expiraEn: data.expira_en,
        descripcion: data.descripcion || 'PsicoPlus PRO',
        fuente: data.fuente,
        fechaActivacion: data.updated_at,
        verificado: true,
      },
    };
  } catch (error) {
    return { ok: false, reason: 'error', error };
  }
};

/** Valida el código en el servidor (/api/promo) y, si es válido, activa PRO por los días del código. */
export const activatePromoCode = async (rawCode) => {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code) return { success: false, error: 'Ingresá un código.' };

  let r;
  try {
    const res = await fetch('/api/promo', {
      method: 'POST',
      headers: await headersConSesion(),
      body: JSON.stringify({ code }),
    });
    r = await res.json();
  } catch {
    return { success: false, error: 'No pudimos validar el código. Revisá tu conexión e intentá de nuevo.' };
  }
  if (!r?.ok) return { success: false, error: r?.error || 'Código de activación inválido o no reconocido.' };

  // Con sesión en la nube, el servidor ya activó el plan y devuelve cómo quedó.
  if (r.servidor && r.subscription) {
    const sub = { ...r.subscription, codigoAplicado: r.code, verificado: true };
    saveSubscriptionData(sub);
    return { success: true, subscription: sub, promo: { descripcion: r.descripcion } };
  }

  const expiraEn = new Date();
  expiraEn.setDate(expiraEn.getDate() + r.dias);

  const newSub = {
    plan: PLANS.PRO,
    codigoAplicado: r.code,
    descripcion: r.descripcion,
    fechaActivacion: new Date().toISOString(),
    expiraEn: expiraEn.toISOString(),
  };

  saveSubscriptionData(newSub);
  return { success: true, subscription: newSub, promo: { descripcion: r.descripcion } };
};

/** Pide a /api/mp/checkout el link de pago de Mercado Pago. { ok, url } o { ok: false, error }. */
export const iniciarPagoMercadoPago = async (plan) => {
  const headers = await headersConSesion();
  if (!headers.Authorization) {
    return { ok: false, error: 'Para pagar con Mercado Pago, conectá tu cuenta (iniciá sesión con tu email y contraseña).' };
  }
  try {
    const res = await fetch('/api/mp/checkout', { method: 'POST', headers, body: JSON.stringify({ plan }) });
    const r = await res.json().catch(() => ({}));
    if (!res.ok || !r?.url) return { ok: false, error: r?.error || 'No pudimos abrir Mercado Pago. Probá de nuevo.' };
    return { ok: true, url: r.url };
  } catch {
    return { ok: false, error: 'No pudimos conectar. Revisá tu conexión e intentá de nuevo.' };
  }
};

export const switchPlanDirectly = (planName) => {
  const newSub = {
    plan: planName === PLANS.PRO ? PLANS.PRO : PLANS.FREE,
    fechaActivacion: new Date().toISOString(),
    descripcion: planName === PLANS.PRO ? 'Suscripción PRO Activa' : 'Plan Gratuito Activo',
    expiraEn: planName === PLANS.PRO ? new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString() : null,
  };
  saveSubscriptionData(newSub);
  return newSub;
};

export const checkFeatureAccess = (featureName, subData = null) => {
  const sub = subData || getSubscriptionData();
  const isPro = sub.plan === PLANS.PRO;
  return isPro;
};
