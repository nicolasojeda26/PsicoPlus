import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizarSolicitud } from '../src/lib/agendaPortal.js';

const base = {
  id: 'turno-web-1', pacienteNombre: 'Ana Pérez', pacienteTelefono: '3794000000', fecha: '2026-12-15',
  horaInicio: '10:00', horaFin: '10:45', sedeId: 'sede-centro', modalidad: 'Presencial', coseguroMonto: 3000,
};

test('una solicitud válida entra siempre como "Solicitado (Web)"', () => {
  const t = sanitizarSolicitud({ ...base, estado: 'Atendido', coseguroEstado: 'Cobrado' }, 'abc-123');
  assert.equal(t.estado, 'Solicitado (Web)');
  assert.equal(t.coseguroEstado, 'Pendiente');
  assert.equal(t.id, 'turno-web-abc-123');
  assert.equal(t.pacienteNombre, 'Ana Pérez');
});

test('descarta campos extra y acota textos', () => {
  const t = sanitizarSolicitud({ ...base, evoluciones: ['x'], pacienteNombre: 'x'.repeat(500) }, 'id1');
  assert.equal('evoluciones' in t, false);
  assert.equal(t.pacienteNombre.length, 80);
});

test('rechaza solicitudes sin fecha, hora o nombre válidos', () => {
  assert.equal(sanitizarSolicitud({ ...base, fecha: 'mañana' }), null);
  assert.equal(sanitizarSolicitud({ ...base, horaInicio: '25:00' }), null);
  assert.equal(sanitizarSolicitud({ ...base, pacienteNombre: '  ' }), null);
  assert.equal(sanitizarSolicitud(null), null);
});

test('coseguro inválido queda en 0', () => {
  assert.equal(sanitizarSolicitud({ ...base, coseguroMonto: -5 }, 'a').coseguroMonto, 0);
  assert.equal(sanitizarSolicitud({ ...base, coseguroMonto: 'mucho' }, 'a').coseguroMonto, 0);
});
