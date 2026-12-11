import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completar } from '../lib/arbol.js';
import { solapesDePersonas } from '../lib/personas.js';
import { aporteDeRama, duracionDeHoja, duracionDeRama, estimacionAlCambiarDias, estimacionDe } from '../lib/reglas.js';
import { derivar } from '../lib/sumas.js';

const duracion = (lista, id) => derivar(lista.map(completar)).porId.get(id).duracion;

test('estimación inicial: la fijada o, mientras no haya, los días que faltan', () => {
  assert.equal(estimacionDe({ estimacionInicial: 5, dias: 2 }), 5);
  assert.equal(estimacionDe({ estimacionInicial: null, dias: 2 }), 2);
  assert.equal(estimacionDe({ estimacionInicial: null, dias: null }), null);
  assert.equal(estimacionDe({ estimacionInicial: 0, dias: 2 }), 0);
});

test('estimación inicial: se fija sola la primera vez que cambian los días y ya no se mueve', () => {
  assert.equal(estimacionAlCambiarDias({ estimacionInicial: null, dias: null }, 5), 5, 'no tenía días: vale lo que se le pone');
  assert.equal(estimacionAlCambiarDias({ estimacionInicial: null, dias: 6 }, 4), 6, 'tenía días: vale lo que tenía');
  assert.equal(estimacionAlCambiarDias({ estimacionInicial: 6, dias: 4 }, 1), 6);
  assert.equal(estimacionAlCambiarDias({ estimacionInicial: null, dias: 6 }, null), 6);
});

test('duración: las reglas, una por una', () => {
  assert.deepEqual(duracionDeHoja(5, false), { enFila: 5, enParalelo: 0 });
  assert.deepEqual(duracionDeHoja(5, true), { enFila: 0, enParalelo: 5 });
  assert.deepEqual(duracionDeRama([]), { enFila: 0, enParalelo: 0 });
  assert.deepEqual(duracionDeRama([{ enFila: 2, enParalelo: 5 }, { enFila: 4, enParalelo: 3 }]), { enFila: 6, enParalelo: 5 }, 'en fila se suma; en paralelo cuenta el mayor');
  assert.deepEqual(aporteDeRama({ enFila: 6, enParalelo: 5 }, false), { enFila: 6, enParalelo: 5 }, 'sube sus dos partes tal cual');
  assert.deepEqual(aporteDeRama({ enFila: 6, enParalelo: 5 }, true), { enFila: 0, enParalelo: 11 }, 'marcada, sube entera en paralelo');
});

test('duración: sin nada paralelizable es igual a la suma', () => {
  const lista = [{ id: 'p' }, { id: 'a', padre: 'p', dias: 5 }, { id: 'b', padre: 'p', dias: 3 }];
  assert.deepEqual(duracion(lista, 'p'), { enFila: 8, enParalelo: 0, dias: 8 });
  assert.deepEqual(duracion(lista, 'a'), { enFila: 5, enParalelo: 0, dias: 5 });
});

test('duración: de las hojas paralelizables cuenta la mayor, y las demás se suman', () => {
  const lista = [
    { id: 'p' },
    { id: 'a', padre: 'p', dias: 5, paralelizable: true },
    { id: 'b', padre: 'p', dias: 3, paralelizable: true },
    { id: 'c', padre: 'p', dias: 2 },
    { id: 'd', padre: 'p', dias: 4 },
  ];
  assert.deepEqual(duracion(lista, 'p'), { enFila: 6, enParalelo: 5, dias: 11 });
  assert.equal(derivar(lista.map(completar)).porId.get('p').suma.confirmados, 14, 'la suma de esfuerzo no cambia');
  assert.equal(derivar(lista.map(completar)).porId.get('a').enParalelo, true);
  assert.equal(derivar(lista.map(completar)).porId.get('c').enParalelo, false);
});

test('duración: una paralelizable sola no acorta nada', () => {
  const lista = [{ id: 'p' }, { id: 'a', padre: 'p', dias: 5, paralelizable: true }, { id: 'c', padre: 'p', dias: 2 }];
  assert.equal(duracion(lista, 'p').dias, 7);
});

test('duración: una rama sube sus días en fila y sus días paralelizables por separado', () => {
  const lista = [
    { id: 'g' },
    { id: 'p1', padre: 'g' },
    { id: 'a', padre: 'p1', dias: 5, paralelizable: true },
    { id: 'b', padre: 'p1', dias: 3, paralelizable: true },
    { id: 'p2', padre: 'g' },
    { id: 'c', padre: 'p2', dias: 4, paralelizable: true },
    { id: 'd', padre: 'p2', dias: 2 },
  ];
  assert.equal(duracion(lista, 'p1').dias, 5);
  assert.equal(duracion(lista, 'p2').dias, 6);
  assert.deepEqual(duracion(lista, 'g'), { enFila: 2, enParalelo: 5, dias: 7 }, 'lo paralelizable de las dos ramas se superpone');
  assert.deepEqual(derivar(lista.map(completar)).resumen.duracion, { enFila: 2, enParalelo: 5, dias: 7 }, 'las raíces cuentan como hermanas');
});

test('duración: una hoja bloqueada va en fila aunque esté marcada, hasta que se hace lo que espera', () => {
  const lista = (aHecha) => [
    { id: 'p' },
    { id: 'a', padre: 'p', dias: 5, paralelizable: true, hecho: aHecha },
    { id: 'b', padre: 'p', dias: 3, paralelizable: true, dependeDe: ['a'] },
  ];
  assert.deepEqual(duracion(lista(false), 'p'), { enFila: 3, enParalelo: 5, dias: 8 });
  assert.equal(derivar(lista(false).map(completar)).porId.get('b').enParalelo, false);
  assert.deepEqual(duracion(lista(true), 'p'), { enFila: 0, enParalelo: 3, dias: 3 });
});

test('duración: el bloqueo de una rama alcanza a sus hojas, que van en fila', () => {
  const lista = [
    { id: 'x', dias: 1 },
    { id: 'p', dependeDe: ['x'] },
    { id: 'a', padre: 'p', dias: 5, paralelizable: true },
    { id: 'b', padre: 'p', dias: 3, paralelizable: true },
  ];
  assert.equal(duracion(lista, 'p').dias, 8);
});

test('duración: una rama marcada sube entera en paralelo, como dos colas de trabajo a la vez', () => {
  const colas = (marcadas) => [
    { id: 'g' },
    { id: 'ana', padre: 'g', paralelizable: marcadas },
    { id: 'a1', padre: 'ana', dias: 3 },
    { id: 'a2', padre: 'ana', dias: 4 },
    { id: 'luis', padre: 'g', paralelizable: marcadas },
    { id: 'l1', padre: 'luis', dias: 5 },
    { id: 'l2', padre: 'luis', dias: 2 },
  ];
  assert.equal(duracion(colas(false), 'g').dias, 14);
  assert.deepEqual(duracion(colas(true), 'g'), { enFila: 0, enParalelo: 7, dias: 7 });
  assert.equal(duracion(colas(true), 'ana').dias, 7, 'por dentro sigue en fila');
  assert.equal(derivar(colas(true).map(completar)).porId.get('ana').enParalelo, true);
});

test('duración: una rama marcada no sube en paralelo si algo de ella espera a algo de fuera', () => {
  const lista = [
    { id: 'g' },
    { id: 'x', padre: 'g', paralelizable: true },
    { id: 'a', padre: 'x', dias: 5 },
    { id: 'y', padre: 'g', paralelizable: true },
    { id: 'b', padre: 'y', dias: 3, dependeDe: ['a'] },
    { id: 'c', padre: 'y', dias: 1, dependeDe: ['b'] },
  ];
  const { porId } = derivar(lista.map(completar));
  assert.equal(porId.get('x').enParalelo, true);
  assert.equal(porId.get('y').enParalelo, false, 'b espera a «a», que está fuera de «y»');
  assert.deepEqual(porId.get('g').duracion, { enFila: 4, enParalelo: 5, dias: 9 });

  const porDentro = [{ id: 'g' }, { id: 'y', padre: 'g', paralelizable: true }, { id: 'b', padre: 'y', dias: 3 }, { id: 'c', padre: 'y', dias: 1, dependeDe: ['b'] }];
  assert.equal(derivar(porDentro.map(completar)).porId.get('y').enParalelo, true, 'esperar a algo de dentro no le quita lo paralelo');
});

test('duración: lo hecho y lo despriorizado no duran, y una hoja sin definir cuenta 0', () => {
  const lista = [
    { id: 'p' },
    { id: 'a', padre: 'p', dias: 5, hecho: true },
    { id: 'b', padre: 'p', dias: 3, despriorizado: true, paralelizable: true },
    { id: 'c', padre: 'p', dias: 2 },
    { id: 'd', padre: 'p' },
  ];
  const { porId } = derivar(lista.map(completar));
  assert.deepEqual(porId.get('p').duracion, { enFila: 2, enParalelo: 0, dias: 2 });
  assert.deepEqual(porId.get('a').duracion, { enFila: 0, enParalelo: 0, dias: 0 });
  assert.equal(porId.get('b').enParalelo, false);
  assert.equal(porId.get('p').suma.noDefinidas, 1, 'con hojas sin definir, la duración es un mínimo');
});

test('hechos: una hoja hecha cuenta por su estimación inicial, no por lo que le faltaba', () => {
  const lista = [
    { id: 'p' },
    { id: 'a', padre: 'p', dias: 1, estimacionInicial: 5, hecho: true },
    { id: 'b', padre: 'p', dias: 2, hecho: true },
    { id: 'c', padre: 'p', dias: 3, estimacionInicial: 8 },
  ];
  assert.deepEqual(derivar(lista.map(completar)).porId.get('p').suma, { confirmados: 3, noDefinidas: 0, incompletas: 0, hechos: 7, despriorizados: 0 });
});

test('solapes de personas: avisa en la rama que reúne dos paralelizables de la misma persona', () => {
  const lista = [
    { id: 'g' },
    { id: 'p1', padre: 'g' },
    { id: 'a', padre: 'p1', dias: 5, paralelizable: true, asignados: ['ana'] },
    { id: 'b', padre: 'p1', dias: 3, paralelizable: true, asignados: ['ana', 'luis'] },
    { id: 'c', padre: 'p1', dias: 3, asignados: ['ana'] },
    { id: 'p2', padre: 'g' },
    { id: 'd', padre: 'p2', dias: 4, paralelizable: true, asignados: ['luis'] },
    { id: 'e', padre: 'p2', dias: 4, paralelizable: true, asignados: ['marta'], hecho: true },
    { id: 'f', padre: 'p2', dias: 4, paralelizable: true, asignados: ['marta'] },
  ].map(completar);
  const solapes = solapesDePersonas(derivar(lista));
  assert.deepEqual(solapes.get('p1'), [{ persona: 'ana', entregables: ['a', 'b'] }], 'lo que va en fila no cuenta');
  assert.deepEqual(solapes.get('g'), [{ persona: 'luis', entregables: ['b', 'd'] }], 'se anota donde se juntan, no más arriba ni más abajo');
  assert.equal(solapes.has('p2'), false, 'lo hecho no cuenta');
});

test('solapes de personas: una rama marcada cuenta como un solo trabajo con todas sus personas', () => {
  const lista = [
    { id: 'g' },
    { id: 'x', padre: 'g', paralelizable: true },
    { id: 'x1', padre: 'x', dias: 3, asignados: ['ana'] },
    { id: 'x2', padre: 'x', dias: 4, asignados: ['ana'] },
    { id: 'y', padre: 'g', paralelizable: true, asignados: ['ana'] },
    { id: 'y1', padre: 'y', dias: 5 },
  ].map(completar);
  const solapes = solapesDePersonas(derivar(lista));
  assert.deepEqual([...solapes.keys()], ['g']);
  assert.deepEqual(solapes.get('g'), [{ persona: 'ana', entregables: ['x', 'y'] }]);
});
