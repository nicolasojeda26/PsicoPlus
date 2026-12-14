// Precios de PsicoPlus PRO (ARS). Los usa la app (landing, modal) y el servidor (Mercado Pago),
// así el monto que se cobra y el que se muestra son siempre el mismo.

export const PRO_PRICING = {
  monthly: { total: 8000, perMonth: 8000, label: 'Mensual', dias: 31 },
  annual: { total: 60000, perMonth: 5000, label: 'Anual', dias: 366 },
};
