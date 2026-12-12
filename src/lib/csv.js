// Exportación a CSV que Excel (configuración regional argentina) abre directo:
// separador ";" y BOM UTF-8 para que respete tildes y eñes.

const celda = (v) => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  // Evita que Excel interprete fórmulas inyectadas en textos (=, +, -, @).
  const seguro = /^[=+\-@]/.test(s) && typeof v !== 'number' ? `'${s}` : s;
  return /[";\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
};

export const toCSV = (filas) => '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n');

export const descargarCSV = (nombre, filas) => {
  const blob = new Blob([toCSV(filas)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
