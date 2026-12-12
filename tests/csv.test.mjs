import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCSV } from '../src/lib/csv.js';

test('arma CSV con ; , BOM y comillas cuando hace falta', () => {
  const out = toCSV([['Paciente', 'Monto'], ['Pérez; Ana', 1500.5], ['Dice "hola"', 0]]);
  assert.equal(out, '﻿Paciente;Monto\r\n"Pérez; Ana";1500,5\r\n"Dice ""hola""";0');
});

test('neutraliza fórmulas en textos', () => {
  assert.equal(toCSV([['=HYPERLINK("x")']]), '﻿"\'=HYPERLINK(""x"")"');
  assert.equal(toCSV([[-300]]), '﻿-300');
});
