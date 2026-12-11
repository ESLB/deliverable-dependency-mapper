import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criticidadEfectiva, situacionDe } from '../lib/reglas.js';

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

const sinMarcas = { despriorizado: false, ancestroDespriorizado: false, hecho: false, ancestroHecho: false, hijos: [], desgloseIncompleto: false };
const situacion = (marcas) => situacionDe({ ...sinMarcas, ...marcas });

test('hecho: marcado o heredado de un ancestro; nunca por tener todos los hijos hechos', () => {
  assert.deepEqual(situacion({}), { situacion: 'pendiente', motivo: null });
  assert.deepEqual(situacion({ hecho: true }), { situacion: 'hecho', motivo: 'propio' });
  assert.deepEqual(situacion({ ancestroHecho: true }), { situacion: 'hecho', motivo: 'heredado' });
  assert.deepEqual(situacion({ hijos: ['hecho', 'hecho'] }), { situacion: 'pendiente', motivo: null }, 'sigue pendiente hasta que se marca');
  assert.deepEqual(situacion({ hecho: true, hijos: ['hecho', 'hecho'] }), { situacion: 'hecho', motivo: 'propio' });
  assert.deepEqual(situacion({ hijos: ['hecho', 'pendiente'] }), { situacion: 'pendiente', motivo: null });
});

test('hecho: una rama con el desglose incompleto no se da por hecha aunque sus hijos lo estén', () => {
  assert.deepEqual(situacion({ hijos: ['hecho'], desgloseIncompleto: true }), { situacion: 'pendiente', motivo: null });
});

test('despriorizado: marcado, heredado de un ancestro o por tener todos los hijos despriorizados', () => {
  assert.deepEqual(situacion({ despriorizado: true }), { situacion: 'despriorizado', motivo: 'propio' });
  assert.deepEqual(situacion({ ancestroDespriorizado: true }), { situacion: 'despriorizado', motivo: 'heredado' });
  assert.deepEqual(situacion({ hijos: ['despriorizado', 'despriorizado'] }), { situacion: 'despriorizado', motivo: 'hijos' });
  assert.deepEqual(situacion({ hijos: ['despriorizado'], desgloseIncompleto: true }), { situacion: 'pendiente', motivo: null }, 'todavía le faltan hojas por identificar');
});

test('despriorizado: solo despriorizan a su rama si lo están todos los hijos', () => {
  assert.deepEqual(situacion({ hijos: ['hecho', 'despriorizado'] }), { situacion: 'pendiente', motivo: null });
  assert.deepEqual(situacion({ hijos: ['pendiente', 'despriorizado'] }), { situacion: 'pendiente', motivo: null });
});

test('despriorizado: manda sobre hecho, y una marca propia manda sobre lo que digan los hijos', () => {
  assert.deepEqual(situacion({ despriorizado: true, hecho: true }), { situacion: 'despriorizado', motivo: 'propio' });
  assert.deepEqual(situacion({ ancestroDespriorizado: true, hecho: true }), { situacion: 'despriorizado', motivo: 'heredado' });
  assert.deepEqual(situacion({ despriorizado: true, ancestroHecho: true }), { situacion: 'despriorizado', motivo: 'propio' });
  assert.deepEqual(situacion({ hecho: true, hijos: ['despriorizado'] }), { situacion: 'hecho', motivo: 'propio' });
});
