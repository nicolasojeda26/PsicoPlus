// Validación de códigos promocionales en el servidor: así los códigos no quedan a la vista
// en el JavaScript que descarga cualquier visitante.
// Se pueden reemplazar sin tocar el código con la variable de entorno PROMO_CODES (JSON), p. ej.:
//   PROMO_CODES={"COLEGIOPSICO":{"dias":180,"descripcion":"Convenio Colegio (6 meses PRO)"}}

const CODIGOS_POR_DEFECTO = {
  LANZAMIENTO2026: { dias: 365, descripcion: 'Acceso PRO 1 Año Bonificado (Lanzamiento)' },
  COLEGIOPSICO: { dias: 180, descripcion: 'Convenio Colegio de Psicólogos (6 meses PRO)' },
  PROMOVIP: { dias: 365, descripcion: 'Membresía PRO VIP' },
  PSICOPLUSPRO: { dias: 365, descripcion: 'Código Oficial de Activación PRO' },
  DEMOPRO: { dias: 30, descripcion: 'Prueba PRO 30 Días' },
};

const codigos = () => {
  const raw = process.env.PROMO_CODES;
  if (!raw) return CODIGOS_POR_DEFECTO;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : CODIGOS_POR_DEFECTO;
  } catch {
    console.error('PROMO_CODES no es un JSON válido; se usan los códigos por defecto.');
    return CODIGOS_POR_DEFECTO;
  }
};

/** Devuelve { ok, dias, descripcion } o { ok: false, error }. */
export const validarCodigo = (raw) => {
  const code = String(raw || '').trim().toUpperCase().slice(0, 40);
  const promo = code ? codigos()[code] : null;
  if (!promo || !(Number(promo.dias) > 0)) {
    return { ok: false, error: 'Código de activación inválido o no reconocido.' };
  }
  return { ok: true, code, dias: Number(promo.dias), descripcion: String(promo.descripcion || 'PsicoPlus PRO') };
};
