import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESCALAS, cabeceraDe, diasCubiertosDe, finesDeSemanaDe, lineasDe, lunesDe, rangoDelGantt, reglaDe } from '../lib/escala.js';

// Diciembre de 2026: el sábado 12 es «hoy»; los lunes son el 7, el 14 y el 28.
const AHORA = '2026-12-12T10:30';

test('lunesDe: el lunes de su semana, también desde el domingo', () => {
  assert.equal(lunesDe('2026-12-07'), '2026-12-07');
  assert.equal(lunesDe('2026-12-12'), '2026-12-07');
  assert.equal(lunesDe('2026-12-13'), '2026-12-07');
  assert.equal(lunesDe('2027-01-01'), '2026-12-28');
});

test('rango: del lunes de esta semana al final de la semana del fin más el margen', () => {
  const rango = rangoDelGantt({ ahora: AHORA, fin: '2027-01-26T18:00', escala: 'semanas' });
  // 26 ene + 14 días = 9 feb, martes: su semana acaba el domingo 14.
  assert.deepEqual(rango, { desde: '2026-12-07', hasta: '2027-02-14', recortado: false, ultimoDia: '2027-01-26' });
  assert.equal(rangoDelGantt({ ahora: AHORA, fin: '2027-01-26T18:00', escala: 'meses' }).hasta, '2027-02-28', 'en Meses, hasta el final del mes');
  assert.equal(rangoDelGantt({ ahora: AHORA, fin: '2026-12-14T09:00', escala: 'dias' }).hasta, '2026-12-27');
});

test('rango: las fechas que se dibujan lo alargan', () => {
  const rango = rangoDelGantt({ ahora: AHORA, fin: '2027-01-26T18:00', fechas: ['2027-03-31T18:00', '2026-11-01T18:00'], escala: 'semanas' });
  assert.equal(rango.ultimoDia, '2027-03-31');
  assert.equal(rango.hasta, '2027-04-18');
});

test('rango: empieza en la semana del último repaso si fue en las últimas cuatro semanas', () => {
  const con = (fecha) => rangoDelGantt({ ahora: AHORA, fin: '2027-01-26T18:00', repasos: [{ fecha: '2026-10-01T10:00' }, { fecha }], escala: 'semanas' }).desde;
  assert.equal(con('2026-12-03T17:00'), '2026-11-30');
  assert.equal(con('2026-11-14T17:00'), '2026-11-09', 'hace 28 días todavía cuenta');
  assert.equal(con('2026-11-13T17:00'), '2026-12-07', 'hace 29, ya no');
  assert.equal(con('2026-12-08T17:00'), '2026-12-07', 'en esta misma semana');
  assert.equal(rangoDelGantt({ ahora: AHORA, fin: AHORA, escala: 'semanas' }).desde, '2026-12-07', 'sin repasos');
});

test('rango: un programa larguísimo se corta en el tope de la escala', () => {
  for (const escala of Object.keys(ESCALAS)) {
    const rango = rangoDelGantt({ ahora: AHORA, fin: '2090-01-01T18:00', escala });
    assert.equal(rango.recortado, true);
    assert.equal(rango.ultimoDia, '2090-01-01');
    assert.equal(reglaDe(rango, escala).dias, ESCALAS[escala].tope, escala);
  }
});

test('regla: un día por casilla, y dentro de ella solo la jornada', () => {
  const regla = reglaDe({ desde: '2026-12-07', hasta: '2026-12-20' }, 'dias');
  assert.equal(regla.dias, 14);
  assert.equal(regla.ancho, 14 * 30);
  assert.equal(regla.x('2026-12-07T09:00'), 0);
  assert.equal(regla.x('2026-12-07T00:00'), 0, 'antes de las 9am es el principio del día');
  assert.equal(regla.x('2026-12-07T14:00'), (5 / 9) * 30, 'la mañana son 5 de las 9 horas');
  assert.equal(regla.x('2026-12-07T18:00'), 30, 'las 6pm, el borde derecho');
  assert.equal(regla.x('2026-12-08T09:00'), 30, 'y ahí empieza el día siguiente');
  assert.equal(regla.x('2026-12-14T09:00'), 7 * 30);
  assert.equal(regla.x('2026-12-01T09:00'), -6 * 30, 'fuera del rango también tiene sitio');
  assert.equal(regla.xDelDia('2026-12-09'), 60);
  assert.equal(regla.diaEn(65), '2026-12-09');
  assert.equal(regla.diaEn(-1), null);
  assert.equal(regla.diaEn(14 * 30), null);
});

test('cabecera: meses y días, meses y semanas, años y meses', () => {
  const rango = { desde: '2026-11-30', hasta: '2027-01-10' };
  const dias = cabeceraDe(reglaDe(rango, 'dias'));
  assert.deepEqual(dias.arriba.map((p) => [p.texto, p.x, p.ancho]), [['nov 2026', 0, 30], ['dic', 30, 31 * 30], ['ene 2027', 32 * 30, 10 * 30]]);
  assert.equal(dias.abajo.length, 42);
  assert.deepEqual(dias.abajo[0], { x: 0, ancho: 30, texto: '30', titulo: 'lun 30 nov', finDeSemana: false });
  assert.equal(dias.abajo[5].finDeSemana, true, 'el sábado 5');

  const semanas = cabeceraDe(reglaDe(rango, 'semanas'));
  assert.deepEqual(semanas.abajo.map((p) => p.texto), ['30', '7', '14', '21', '28', '4']);
  assert.equal(semanas.abajo[1].x, 7 * 12);
  assert.equal(semanas.abajo[1].ancho, 7 * 12);
  assert.equal(semanas.abajo[5].titulo, 'Semana del lun 4 ene 2027');

  const meses = cabeceraDe(reglaDe({ desde: '2026-11-30', hasta: '2027-02-28' }, 'meses'));
  assert.deepEqual(meses.arriba.map((p) => p.texto), ['2026', '2027']);
  assert.deepEqual(meses.abajo.map((p) => p.texto), ['nov', 'dic', 'ene', 'feb']);
  assert.equal(meses.abajo[2].x, 32 * 3);
});

test('líneas del fondo: meses fuertes y, salvo en Meses, semanas', () => {
  const rango = { desde: '2026-11-30', hasta: '2026-12-20' };
  assert.deepEqual(lineasDe(reglaDe(rango, 'semanas')), [{ x: 12, fuerte: true }, { x: 84, fuerte: false }, { x: 168, fuerte: false }]);
  assert.deepEqual(lineasDe(reglaDe(rango, 'meses')), [{ x: 3, fuerte: true }]);
});

test('fines de semana: sábado y domingo de una pieza, recortados al rango', () => {
  assert.deepEqual(finesDeSemanaDe(reglaDe({ desde: '2026-12-06', hasta: '2026-12-19' }, 'semanas')), [
    { x: 0, ancho: 12 },
    { x: 6 * 12, ancho: 24 },
    { x: 13 * 12, ancho: 12 },
  ]);
});

test('días cubiertos: solo los laborables del rango, con su parte', () => {
  const regla = reglaDe({ desde: '2026-12-07', hasta: '2026-12-20' }, 'dias');
  const piezas = diasCubiertosDe(
    [
      { desde: '2026-12-01', hasta: '2026-12-07', parte: 'dia' },
      { desde: '2026-12-11', hasta: '2026-12-14', parte: 'manana' },
      { desde: '2026-12-18', hasta: '2027-01-30', parte: 'tarde' },
    ],
    regla,
  );
  assert.deepEqual(piezas.map((p) => [p.dia, p.parte]), [['2026-12-07', 'dia'], ['2026-12-11', 'manana'], ['2026-12-14', 'manana'], ['2026-12-18', 'tarde']]);
  assert.deepEqual([piezas[0].x, piezas[0].ancho], [0, 30]);
  assert.equal(piezas[1].x, 4 * 30);
  assert.ok(Math.abs(piezas[1].ancho - (5 / 9) * 30) < 1e-9, 'la mañana, 5 de las 9 horas');
  assert.equal(piezas[3].x + piezas[3].ancho, 12 * 30, 'la tarde acaba en el borde derecho');
  assert.deepEqual(diasCubiertosDe(undefined, regla), []);
});
