// Dominio activo de PsicoPlus para enlaces compartidos (cuando se delegue psicoplus.net.ar, actualizar VITE_SITE_URL o este valor).
export const SITE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL) || 'https://psicoplus-iota.vercel.app';

export const getSiteUrl = () => {
  if (typeof window !== 'undefined' && window.location?.origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(window.location.origin)) {
    return window.location.origin;
  }
  return SITE_URL;
};
