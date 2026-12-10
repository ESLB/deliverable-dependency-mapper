import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criticidadEfectiva, motivoHecho } from '../lib/reglas.js';

test('criticidad: sin propia hereda la del padre', () => {
  assert.deepEqual(criticidadEfectiva(null, 'media'), { valor: 'media', origen: 'heredada' });
});

test('criticidad: una propia más alta que la heredada manda', () => {
  assert.deepEqual(criticidadEfectiva('alta', 'media'), { valor: 'alta', origen: 'propia' });
});

test('criticidad: una propia más baja no rebaja la heredada', () => {
  assert.deepEqual(criticidadEfectiva('baja', 'alta'), { valor: 'alta', origen: 'heredada' });
});

test('criticidad: una propia igual a la heredada cuenta como propia', () => {
  assert.deepEqual(criticidadEfectiva('media', 'media'), { valor: 'media', origen: 'propia' });
});

test('criticidad: una raíz usa la propia', () => {
  assert.deepEqual(criticidadEfectiva('baja', null), { valor: 'baja', origen: 'propia' });
});

test('criticidad: sin propia ni heredada queda sin definir', () => {
  assert.deepEqual(criticidadEfectiva(null, null), { valor: null, origen: null });
});

test('hecho: marcado, heredado de un ancestro o por tener todos los hijos hechos', () => {
  const base = { marcado: false, ancestroMarcado: false, hijosHechos: [], desgloseIncompleto: false };
  assert.equal(motivoHecho(base), null);
  assert.equal(motivoHecho({ ...base, marcado: true }), 'propio');
  assert.equal(motivoHecho({ ...base, ancestroMarcado: true }), 'heredado');
  assert.equal(motivoHecho({ ...base, hijosHechos: [true, true] }), 'hijos');
  assert.equal(motivoHecho({ ...base, hijosHechos: [true, false] }), null);
});

test('hecho: una rama con el desglose incompleto no se da por hecha aunque sus hijos lo estén', () => {
  assert.equal(
    motivoHecho({ marcado: false, ancestroMarcado: false, hijosHechos: [true], desgloseIncompleto: true }),
    null,
  );
});
