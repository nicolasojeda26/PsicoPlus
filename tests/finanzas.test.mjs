import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularResumenFinanzas } from '../src/lib/finanzas.js';

const sedes = [
  { id: 's1', nombre: 'Centro' },
  { id: 's2', nombre: 'Online' },
];

const turnos = [
  { id: 't1', sedeId: 's1', estado: 'Atendido', coseguroEstado: 'Cobrado', coseguroMonto: 3000.1, medioPago: 'Efectivo' },
  { id: 't2', sedeId: 's1', estado: 'Confirmado', coseguroEstado: 'Cobrado', coseguroMonto: 3000.2, medioPago: 'Transferencia' },
  { id: 't3', sedeId: 's2', estado: 'Confirmado', coseguroEstado: 'Pendiente', coseguroMonto: 5000, medioPago: 'Mercado Pago' },
  // Turno cancelado NO debe sumar en cobrados ni en pendientes:
  { id: 't4', sedeId: 's1', estado: 'Cancelado', coseguroEstado: 'Pendiente', coseguroMonto: 9999, medioPago: 'Efectivo' },
  { id: 't5', sedeId: 's2', estado: 'Cancelado', coseguroEstado: 'Cobrado', coseguroMonto: 8888, medioPago: 'Mercado Pago' },
];

const liquidaciones = [
  { id: 'l1', estado: 'Cobrada', montoBruto: 100000.1 },
  { id: 'l2', estado: 'Cobrada', montoBruto: 50000.2 },
  { id: 'l3', estado: 'Presentada', montoBruto: 40000 },
  { id: 'l4', estado: 'Liquidada', montoBruto: 25000 },
  { id: 'l5', estado: 'Borrador', montoBruto: 10000 },
];

test('excluye turnos cancelados y redondea centavos correctamente', () => {
  const r = calcularResumenFinanzas({ turnos, liquidaciones, sedes, selectedSedeId: 'all' });
  assert.equal(r.totalCosegurosCobrados, 6000.3);
  assert.equal(r.totalCosegurosPendientes, 5000);
  assert.equal(r.efectivoTotal, 3000.1);
  assert.equal(r.transferenciaTotal, 3000.2);
  assert.equal(r.mercadoPagoTotal, 0);
  assert.equal(r.totalOSCobrado, 150000.3);
  assert.equal(r.totalOSLiquidando, 65000);
});

test('filtra KPIs y medios de pago según sede seleccionada', () => {
  const r = calcularResumenFinanzas({ turnos, liquidaciones, sedes, selectedSedeId: 's2' });
  assert.equal(r.totalCosegurosCobrados, 0);
  assert.equal(r.totalCosegurosPendientes, 5000);
  assert.equal(r.efectivoTotal, 0);
  assert.equal(r.transferenciaTotal, 0);
});

test('maneja 0 registros sin NaN ni errores', () => {
  const r = calcularResumenFinanzas({ turnos: [], liquidaciones: [], sedes, selectedSedeId: 'all' });
  assert.equal(r.totalCosegurosCobrados, 0);
  assert.equal(r.totalCosegurosPendientes, 0);
  assert.deepEqual(r.ingresosPorSede.map((x) => x.porcentaje), [0, 0]);
});
