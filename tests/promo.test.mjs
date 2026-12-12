import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarCodigo } from '../server/promo.js';
import handler from '../api/promo.js';

test('valida códigos sin importar mayúsculas ni espacios', () => {
  const r = validarCodigo('  colegiopsico ');
  assert.equal(r.ok, true);
  assert.equal(r.dias, 180);
});

test('rechaza códigos inexistentes o vacíos', () => {
  assert.equal(validarCodigo('NOEXISTE').ok, false);
  assert.equal(validarCodigo('').ok, false);
});

test('PROMO_CODES reemplaza la lista por defecto', () => {
  process.env.PROMO_CODES = JSON.stringify({ NUEVO: { dias: 10, descripcion: 'x' } });
  try {
    assert.equal(validarCodigo('NUEVO').dias, 10);
    assert.equal(validarCodigo('DEMOPRO').ok, false);
  } finally {
    delete process.env.PROMO_CODES;
  }
});

test('el endpoint solo acepta POST', async () => {
  let status; let body;
  const res = { setHeader() {}, status(c) { status = c; return res; }, json(o) { body = o; } };
  await handler({ method: 'GET' }, res);
  assert.equal(status, 405);
  await handler({ method: 'POST', body: { code: 'DEMOPRO' } }, res);
  assert.equal(status, 200);
  assert.equal(body.dias, 30);
});
