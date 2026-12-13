import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../lib/arbol.js';
import { buscarEntre, ordenarPorCercania, prepararBusqueda } from '../lib/buscador.js';
import { derivar } from '../lib/sumas.js';

// a ─┬─ a1 ─┬─ a11 (Bocetos)
//    │      ├─ a12 (Maqueta, hecha)
//    │      └─ a13 (Colores)
//    ├─ a2 ─── a21 (Textos legales)
//    └─ a3 (Página web, despriorizada)
// b ─┬─ b1 (Contrato)
//    └─ b2 (Maqueta web)
// c (Web) ─── c1 (Maqueta de la portada)
const ENTREGABLES = [
  { id: 'a', nombre: 'Alfa' },
  { id: 'a1', padre: 'a', nombre: 'Diseño' },
  { id: 'a11', padre: 'a1', nombre: 'Bocetos', dias: 1 },
  { id: 'a12', padre: 'a1', nombre: 'Maqueta', dias: 1, hecho: true },
  { id: 'a13', padre: 'a1', nombre: 'Colores', dias: 1 },
  { id: 'a2', padre: 'a', nombre: 'Textos' },
  { id: 'a21', padre: 'a2', nombre: 'Textos legales', dias: 1 },
  { id: 'a3', padre: 'a', nombre: 'Página web', dias: 1, despriorizado: true },
  { id: 'b', nombre: 'Beta' },
  { id: 'b1', padre: 'b', nombre: 'Contrato', dias: 1 },
  { id: 'b2', padre: 'b', nombre: 'Maqueta web', dias: 1 },
  { id: 'c', nombre: 'Web' },
  { id: 'c1', padre: 'c', nombre: 'Maqueta de la portada', dias: 1 },
];

const derivados = derivar(normalizar({ entregables: ENTREGABLES }).entregables);
const todosMenos = (id) => ENTREGABLES.map((e) => e.id).filter((otro) => otro !== id);
const buscar = (texto, ids = ENTREGABLES.map((e) => e.id)) => buscarEntre(prepararBusqueda(derivados.indice, ids), texto);

test('ordenarPorCercania: hermanos, lo del padre, lo del abuelo hasta la raíz y el resto; lo pendiente antes', () => {
  assert.deepEqual(ordenarPorCercania(derivados, 'a11', todosMenos('a11')), [
    // Hermanos: lo hecho, después.
    'a13', 'a12',
    // Del padre: el propio padre.
    'a1',
    // De la raíz: la raíz y lo que cuelga de ella; lo despriorizado, al final.
    'a', 'a2', 'a21', 'a3',
    // El resto, en el orden del árbol.
    'b', 'b1', 'b2', 'c', 'c1',
  ]);
});

test('ordenarPorCercania: de una raíz, primero las demás raíces', () => {
  assert.deepEqual(ordenarPorCercania(derivados, 'b', todosMenos('b')), ['a', 'c', 'a1', 'a11', 'a13', 'a2', 'a21', 'b1', 'b2', 'c1', 'a12', 'a3']);
});

test('ordenarPorCercania: ordena solo lo que recibe', () => {
  assert.deepEqual(ordenarPorCercania(derivados, 'a21', ['c1', 'a12', 'a', 'b2']), ['a', 'a12', 'b2', 'c1']);
  assert.deepEqual(ordenarPorCercania(derivados, 'a21', []), []);
});

test('buscarEntre: sin texto, todos y en el orden recibido', () => {
  assert.deepEqual(buscar('', ['c', 'a', 'b']), ['c', 'a', 'b']);
  assert.deepEqual(buscar('   ', ['c', 'a']), ['c', 'a']);
});

test('buscarEntre: sin mayúsculas ni tildes, en cualquier orden', () => {
  assert.deepEqual(buscar('maqueta'), ['a12', 'b2', 'c1']);
  assert.deepEqual(buscar('PAGINA'), ['a3']);
  assert.deepEqual(buscar('legales textos'), ['a21']);
  assert.deepEqual(buscar('zzz'), []);
});

test('buscarEntre: las palabras pueden estar en la ruta, pero primero va lo que coincide en el nombre', () => {
  // «Maqueta web» lo tiene todo en el nombre; la maqueta de la portada, gracias a su raíz «Web».
  assert.deepEqual(buscar('web maqueta'), ['b2', 'c1']);
  // Lo que se llama «Diseño» antes que lo que cuelga de él.
  assert.deepEqual(buscar('DISEÑO'), ['a1', 'a11', 'a12', 'a13']);
  assert.deepEqual(buscar('web'), ['a3', 'b2', 'c', 'c1']);
});

test('buscarEntre: conserva el orden por cercanía', () => {
  const ordenados = ordenarPorCercania(derivados, 'a11', todosMenos('a11'));
  assert.deepEqual(buscar('maqueta', ordenados), ['a12', 'b2', 'c1']);
  // «Alfa» en el nombre, la raíz; lo demás, por la ruta y por cercanía.
  assert.deepEqual(buscar('alfa', ordenados), ['a', 'a13', 'a12', 'a1', 'a2', 'a21', 'a3']);
});
