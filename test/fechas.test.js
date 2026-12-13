import { test } from 'node:test';
import assert from 'node:assert/strict';
import { componerFecha, diasDeCalendarioEntre, diasHabilesEntre, esFechaTentativa, esMomento, estaVencida, formatoDeDias, formatoDia, formatoFecha, formatoFechaLargo, momentoLocal, partesDeFecha } from '../lib/fechas.js';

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

test('momento: un día que existe y una hora cualquiera', () => {
  assert.ok(esMomento('2026-12-10T16:40'));
  assert.ok(esMomento('2026-12-10T00:00'));
  assert.ok(esMomento('2026-12-15T14:00'), 'una fecha tentativa también es un momento');
  assert.ok(!esMomento('2026-12-10T24:00'));
  assert.ok(!esMomento('2026-12-10T10:60'));
  assert.ok(!esMomento('2026-02-30T10:00'), 'día que no existe');
  assert.ok(!esMomento('2026-12-10'));
  assert.ok(!esMomento(null));
});

test('momento: días del calendario entre dos y texto corto del día', () => {
  assert.equal(diasDeCalendarioEntre('2026-12-10T08:00', '2026-12-10T23:00'), 0);
  assert.equal(diasDeCalendarioEntre('2026-12-07T23:00', '2026-12-10T01:00'), 3, 'no mira la hora');
  assert.equal(diasDeCalendarioEntre('2026-12-31T10:00', '2027-01-01T10:00'), 1);
  assert.equal(formatoDia('2026-12-10T16:40', 2026), 'jue 10 dic');
  assert.equal(formatoDia('2026-12-10T16:40', 2027), 'jue 10 dic 2026');
});

test('unos días seguidos: el mes y el año se dicen una vez, y el año solo si no es el actual', () => {
  assert.equal(formatoDeDias('2026-12-25', '2026-12-25', 2026), 'vie 25 dic');
  assert.equal(formatoDeDias('2027-02-01', '2027-02-19', 2027), 'lun 1 – vie 19 feb');
  assert.equal(formatoDeDias('2027-02-01', '2027-02-19', 2026), 'lun 1 – vie 19 feb 2027');
  assert.equal(formatoDeDias('2027-01-29', '2027-02-02', 2027), 'vie 29 ene – mar 2 feb');
  assert.equal(formatoDeDias('2026-12-28', '2027-01-08', 2026), 'lun 28 dic – vie 8 ene 2027');
  assert.equal(formatoDeDias('2026-12-28', '2027-01-08', 2027), 'lun 28 dic 2026 – vie 8 ene');
  assert.equal(formatoDeDias('2027-12-27', '2028-01-07', 2026), 'lun 27 dic 2027 – vie 7 ene 2028');
});

// El 10 de diciembre de 2026 es jueves.
test('días hábiles: de lunes a viernes, de 9am a 6pm, con la mañana y la tarde a medio día', () => {
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2026-12-10T18:00'), 1);
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2026-12-10T14:00'), 0.5);
  assert.equal(diasHabilesEntre('2026-12-10T14:00', '2026-12-10T18:00'), 0.5);
  assert.equal(diasHabilesEntre('2026-12-10T07:00', '2026-12-10T23:00'), 1, 'fuera de la jornada no cuenta');
  assert.equal(diasHabilesEntre('2026-12-10T11:30', '2026-12-10T18:00'), 0.75, 'de hoy cuenta lo que queda');
  assert.equal(diasHabilesEntre('2026-12-10T14:00', '2026-12-11T14:00'), 1);
  assert.equal(diasHabilesEntre('2026-12-10T19:00', '2026-12-11T09:00'), 0);
});

test('días hábiles: salta el fin de semana y no cuenta hacia atrás', () => {
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2026-12-14T09:00'), 2, 'jueves y viernes');
  assert.equal(diasHabilesEntre('2026-12-11T18:00', '2026-12-14T18:00'), 1, 'de viernes por la tarde a lunes por la tarde');
  assert.equal(diasHabilesEntre('2026-12-12T10:00', '2026-12-13T18:00'), 0, 'sábado y domingo');
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2026-12-24T18:00'), 11);
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2027-12-10T09:00'), 261, 'un año entero');
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2026-12-09T18:00'), 0);
  assert.equal(diasHabilesEntre('2026-12-10T09:00', '2026-12-10T09:00'), 0);
});
