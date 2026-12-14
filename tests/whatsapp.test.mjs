import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatArgentinaPhoneForWhatsapp,
  extractOnlineLink,
  createReminderMessage,
  createOrderAlertMessage,
} from '../src/services/whatsapp.js';

test('formatea celulares argentinos sin corromper números de 10 dígitos que contienen "15"', () => {
  // Bug real: antes 379 415-2233 se corrompía quitando "15" del abonado -> 54937942233.
  assert.equal(formatArgentinaPhoneForWhatsapp('379 415-2233'), '5493794152233');
  assert.equal(formatArgentinaPhoneForWhatsapp('011 4515-1234'), '5491145151234');
  // Formatos con 0 + característica + 15 + abonado (12 dígitos) sí quitan el 15:
  assert.equal(formatArgentinaPhoneForWhatsapp('0379 15 4551289'), '5493794551289');
  assert.equal(formatArgentinaPhoneForWhatsapp('011 15 4551-2890'), '5491145512890');
  assert.equal(formatArgentinaPhoneForWhatsapp('02901 15 451289'), '5492901451289');
  // Formatos ya internacionales:
  assert.equal(formatArgentinaPhoneForWhatsapp('+54 9 379 488-9922'), '5493794889922');
  assert.equal(formatArgentinaPhoneForWhatsapp('+54 379 455-1289'), '5493794551289');
  assert.equal(formatArgentinaPhoneForWhatsapp(''), '');
});

test('extrae solo URLs reales de notas sin filtrar notas clínicas ni inventar links', () => {
  assert.equal(
    extractOnlineLink('Enviar link de Meet: https://meet.google.com/abc-defg-hij traer estudio'),
    'https://meet.google.com/abc-defg-hij'
  );
  assert.equal(extractOnlineLink('Paciente con ansiedad, reunión virtual sin link'), '');
  assert.equal(extractOnlineLink(''), '');
});

test('plantillas reemplazan todas las ocurrencias y no inventan links en modalidad Online', () => {
  const msg = createReminderMessage('Hola {nombre}, {nombre}: {sede} ({dia} {hora})', {
    pacienteNombre: 'Ana',
    dia: '2026-12-15',
    hora: '16:00',
    modalidad: 'Online',
    linkOnline: '',
  });
  assert.equal(msg, 'Hola Ana, Ana: modalidad Online por videollamada (2026-12-15 16:00)');

  const alerta = createOrderAlertMessage('{nombre}: quedan {restantes} de {obra_social} ({restantes})', {
    pacienteNombre: 'Lucas',
    obraSocialNombre: 'OSDE',
    sesionesRestantes: 2,
  });
  assert.equal(alerta, 'Lucas: quedan 2 de OSDE (2)');
});
