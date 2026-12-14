import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unirPorId, decidirSync } from '../src/lib/clinicalMerge.js';

const a = { id: 'a', n: 1 }; const b = { id: 'b', n: 1 }; const c = { id: 'c', n: 1 };

test('primera vez: si la nube no tiene la colección, se sube la local', () => {
  assert.deepEqual(decidirSync({ local: [a], remota: null }), { accion: 'subir', datos: [a] });
});

test('sin cambios locales se baja la de la nube', () => {
  const r = decidirSync({ local: [a], remota: [a, b], remotaUpdatedAt: 't2', meta: { sucio: false, remotaVista: 't1' } });
  assert.equal(r.accion, 'bajar');
  assert.deepEqual(r.datos, [a, b]);
});

test('dispositivo nuevo sin datos: baja lo de la nube', () => {
  const r = decidirSync({ local: [], remota: [a, b], remotaUpdatedAt: 't2', meta: {} });
  assert.equal(r.accion, 'bajar');
  assert.deepEqual(r.datos, [a, b]);
});

test('sin cambios y datos iguales no hace nada', () => {
  assert.equal(decidirSync({ local: [a], remota: [a], remotaUpdatedAt: 't1', meta: {} }).accion, 'nada');
});

test('cambios locales y la nube sin tocar: se sube', () => {
  const r = decidirSync({ local: [a, c], remota: [a], remotaUpdatedAt: 't1', meta: { sucio: true, remotaVista: 't1' } });
  assert.equal(r.accion, 'subir');
});

test('cambios en los dos lados: se unen sin perder registros', () => {
  const aLocal = { id: 'a', n: 2 };
  const r = decidirSync({ local: [aLocal, c], remota: [a, b], remotaUpdatedAt: 't2', meta: { sucio: true, remotaVista: 't1' } });
  assert.equal(r.accion, 'unir');
  assert.deepEqual(r.datos.map(x => x.id).sort(), ['a', 'b', 'c']);
  assert.equal(r.datos.find(x => x.id === 'a').n, 2);
});

test('unirPorId ignora registros sin id', () => {
  assert.deepEqual(unirPorId([{ n: 1 }, a], [b]), [a, b]);
});

test('compara fechas de Supabase como instantes', () => {
  const r = decidirSync({ local: [a, c], remota: [a], remotaUpdatedAt: '2026-12-14T21:10:00.123+00:00', meta: { sucio: true, remotaVista: '2026-12-14T21:10:00.123Z' } });
  assert.equal(r.accion, 'subir');
});

test('navegador que nunca sincronizó pero tiene datos: une en vez de pisar', () => {
  const r = decidirSync({ local: [c], remota: [a, b], remotaUpdatedAt: 't2', meta: {} });
  assert.equal(r.accion, 'unir');
  assert.deepEqual(r.datos.map(x => x.id).sort(), ['a', 'b', 'c']);
});
