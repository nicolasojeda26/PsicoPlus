// Servicio de gestión de suscripción y límites para PsicoPlus
import { nsKey, SUBSCRIPTION_KEY } from './storage';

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

/** Precios PRO (ARS). Cambiarlos acá actualiza la landing y el modal de suscripción. */
export const PRO_PRICING = {
  monthly: { total: 8000, perMonth: 8000, label: 'Mensual' },
  annual: { total: 60000, perMonth: 5000, label: 'Anual' },
};
export const ANNUAL_SAVINGS = PRO_PRICING.monthly.perMonth * 12 - PRO_PRICING.annual.total; // 36.000
export const ANNUAL_DISCOUNT_PCT = Math.floor((ANNUAL_SAVINGS / (PRO_PRICING.monthly.perMonth * 12)) * 100); // 37

/** Datos de cobro (transferencia a Mercado Pago). */
export const PAYMENT_INFO = {
  provider: 'Mercado Pago',
  alias: 'nico.adolfo.mp',
  cvu: '0000003100004965726450',
  // WhatsApp donde se reciben los comprobantes (formato internacional, sin +). CONFIRMAR NÚMERO.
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

/** Valida el código en el servidor (/api/promo) y, si es válido, activa PRO por los días del código. */
export const activatePromoCode = async (rawCode) => {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code) return { success: false, error: 'Ingresá un código.' };

  let r;
  try {
    const res = await fetch('/api/promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    r = await res.json();
  } catch {
    return { success: false, error: 'No pudimos validar el código. Revisá tu conexión e intentá de nuevo.' };
  }
  if (!r?.ok) return { success: false, error: r?.error || 'Código de activación inválido o no reconocido.' };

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
