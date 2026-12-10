import { test } from 'node:test';
import assert from 'node:assert/strict';
import { componerFecha, esFechaTentativa, estaVencida, formatoFecha, formatoFechaLargo, momentoLocal, partesDeFecha } from '../lib/fechas.js';

test('fecha tentativa: un día que existe y una de las tres horas', () => {
  assert.ok(esFechaTentativa('2026-12-15T09:00'));
  assert.ok(esFechaTentativa('2026-12-15T14:00'));
  assert.ok(esFechaTentativa('2026-12-15T18:00'));
  assert.ok(esFechaTentativa('2028-02-29T18:00'), 'año bisiesto');
  assert.ok(!esFechaTentativa('2026-12-15T10:00'), 'hora que no se ofrece');
  assert.ok(!esFechaTentativa('2026-12-15T14:30'));
  assert.ok(!esFechaTentativa('2026-12-15'));
  assert.ok(!esFechaTentativa('2027-02-29T18:00'), 'día que no existe');
  assert.ok(!esFechaTentativa('2026-13-01T09:00'));
  assert.ok(!esFechaTentativa(null));
  assert.ok(!esFechaTentativa(20261215));
});

test('fecha tentativa: se compone de un día y una hora, y se descompone en lo mismo', () => {
  assert.equal(componerFecha('2026-12-05', 9), '2026-12-05T09:00');
  assert.deepEqual(partesDeFecha('2026-12-05T09:00'), { dia: '2026-12-05', anio: 2026, mes: 12, diaDelMes: 5, hora: 9 });
  assert.equal(partesDeFecha('ayer'), null);
});

test('fecha tentativa: está vencida cuando ya pasó su hora', () => {
  const ahora = momentoLocal(new Date(2026, 11, 15, 14, 5));
  assert.equal(ahora, '2026-12-15T14:05');
  assert.equal(estaVencida('2026-12-15T14:00', ahora), true);
  assert.equal(estaVencida('2026-12-15T18:00', ahora), false);
  assert.equal(estaVencida('2026-12-14T18:00', ahora), true);
  assert.equal(estaVencida('2027-01-02T09:00', ahora), false);
  assert.equal(estaVencida('2026-12-15T14:00', '2026-12-15T14:00'), false, 'a su hora todavía no');
});

test('fecha tentativa: formato corto, con el año solo si no es el actual, y formato largo', () => {
  assert.equal(formatoFecha('2026-12-15T14:00', 2026), '15 dic 2pm');
  assert.equal(formatoFecha('2027-01-08T09:00', 2026), '8 ene 2027 9am');
  assert.equal(formatoFecha('2026-12-15T18:00'), '15 dic 2026 6pm', 'sin año actual lo lleva siempre');
  assert.equal(formatoFechaLargo('2026-12-15T14:00'), 'martes 15 de diciembre de 2026, 2pm');
  assert.equal(formatoFechaLargo('2028-02-29T09:00'), 'martes 29 de febrero de 2028, 9am');
});
