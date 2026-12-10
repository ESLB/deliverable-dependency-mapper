import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { completar, normalizar } from '../lib/arbol.js';
import { caminoHasta } from '../lib/camino.js';
import { derivar } from '../lib/sumas.js';

const ejemplo = async () => {
  const texto = await readFile(new URL('../ejemplo/entregables.ejemplo.json', import.meta.url), 'utf8');
  return derivar(normalizar(JSON.parse(texto)).entregables);
};

const camino = (lista, id) => caminoHasta(derivar(lista.map(completar)), id);

test('camino: una hoja suelta solo se necesita a sí misma', () => {
  assert.deepEqual(camino([{ id: 'a', dias: 3 }], 'a'), {
    todo: { dias: 3, hojas: 1, sinEstimar: 0, incompletas: 0, ajenas: 0 },
    cadena: { dias: 3, sinEstimar: 0, pasos: ['a'] },
  });
});

test('camino: suma lo que tiene que estar hecho antes y encadena las dependencias', async () => {
  const derivados = await ejemplo();

  assert.deepEqual(caminoHasta(derivados, 'mudanza-traslado'), {
    todo: { dias: 5, hojas: 2, sinEstimar: 0, incompletas: 0, ajenas: 1 },
    cadena: { dias: 5, sinEstimar: 0, pasos: ['mudanza-inventario', 'mudanza-traslado'] },
  });

  // Depende de dos ramas: necesita todas sus hojas pendientes, pero la cadena sigue solo la más larga.
  assert.deepEqual(caminoHasta(derivados, 'web-publicacion'), {
    todo: { dias: 13, hojas: 4, sinEstimar: 1, incompletas: 0, ajenas: 3 },
    cadena: { dias: 9, sinEstimar: 0, pasos: ['web-textos', 'web-publicacion'] },
  });
});

test('camino: en una rama, todo lo necesario es lo que cuelga y la cadena cruza sus dependencias internas', async () => {
  assert.deepEqual(caminoHasta(await ejemplo(), 'web'), {
    todo: { dias: 13, hojas: 4, sinEstimar: 1, incompletas: 1, ajenas: 0 },
    cadena: { dias: 9, sinEstimar: 0, pasos: ['web-textos', 'web-publicacion'] },
  });
});

test('camino: lo hecho no cuenta, ni como entregable ni como dependencia', () => {
  const lista = [
    { id: 'previo', dias: 4, hecho: true },
    { id: 'a', dias: 2, dependeDe: ['previo'] },
  ];
  assert.deepEqual(camino(lista, 'a').cadena.pasos, ['a']);
  assert.equal(camino(lista, 'a').todo.dias, 2);
  assert.deepEqual(camino(lista, 'previo'), {
    todo: { dias: 0, hojas: 0, sinEstimar: 0, incompletas: 0, ajenas: 0 },
    cadena: { dias: 0, sinEstimar: 0, pasos: [] },
  });
});

test('camino: lo despriorizado tampoco cuenta, ni como entregable ni como dependencia', () => {
  const lista = [
    { id: 'previo', dias: 4, despriorizado: true },
    { id: 'rama', dependeDe: ['previo'] },
    { id: 'a', padre: 'rama', dias: 2 },
    { id: 'b', padre: 'rama', dias: 8, despriorizado: true, dependeDe: ['a'] },
  ];
  assert.deepEqual(camino(lista, 'rama'), {
    todo: { dias: 2, hojas: 1, sinEstimar: 0, incompletas: 0, ajenas: 0 },
    cadena: { dias: 2, sinEstimar: 0, pasos: ['a'] },
  });
  assert.deepEqual(camino(lista, 'b').cadena.pasos, []);
});

test('camino: una hoja hereda lo que esperan sus ancestros', () => {
  const lista = [
    { id: 'previo', dias: 1 },
    { id: 'rama', dependeDe: ['previo'] },
    { id: 'hoja', padre: 'rama', dias: 2 },
  ];
  assert.deepEqual(camino(lista, 'hoja'), {
    todo: { dias: 3, hojas: 2, sinEstimar: 0, incompletas: 0, ajenas: 1 },
    cadena: { dias: 3, sinEstimar: 0, pasos: ['previo', 'hoja'] },
  });
});

test('camino: una hoja necesaria por dos lados se suma una sola vez', () => {
  const lista = [
    { id: 'base', dias: 5 },
    { id: 'a', dias: 1, dependeDe: ['base'] },
    { id: 'b', dias: 2, dependeDe: ['base'] },
    { id: 'fin', dias: 1, dependeDe: ['a', 'b'] },
  ];
  assert.deepEqual(camino(lista, 'fin'), {
    todo: { dias: 9, hojas: 4, sinEstimar: 0, incompletas: 0, ajenas: 3 },
    cadena: { dias: 8, sinEstimar: 0, pasos: ['base', 'b', 'fin'] },
  });
});

test('camino: las hojas sin estimar cuentan 0 días y se avisan; a igualdad de días gana la cadena con más por estimar', () => {
  const lista = [
    { id: 'a', dias: 2 },
    { id: 'b', dias: 2 },
    { id: 'c', dependeDe: ['b'] },
    { id: 'fin', dias: 1, dependeDe: ['a', 'c'] },
  ];
  assert.deepEqual(camino(lista, 'fin'), {
    todo: { dias: 5, hojas: 4, sinEstimar: 1, incompletas: 0, ajenas: 3 },
    cadena: { dias: 3, sinEstimar: 1, pasos: ['b', 'c', 'fin'] },
  });
});

test('camino: cuenta las ramas necesarias con el desglose incompleto', () => {
  const lista = [
    { id: 'rama', desgloseIncompleto: true },
    { id: 'hoja', padre: 'rama', dias: 2, hecho: true },
    { id: 'fin', dias: 1, dependeDe: ['rama'] },
  ];
  assert.deepEqual(camino(lista, 'fin'), {
    todo: { dias: 1, hojas: 1, sinEstimar: 0, incompletas: 1, ajenas: 0 },
    cadena: { dias: 1, sinEstimar: 0, pasos: ['fin'] },
  });
});
