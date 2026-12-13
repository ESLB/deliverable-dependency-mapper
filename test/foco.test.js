import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../lib/arbol.js';
import { ajustarFoco, filtrar, hayFiltro, idsDelFoco } from '../lib/filtros.js';
import { filasPorEntregable, gruposPorPersona } from '../lib/filas-gantt.js';
import { programar } from '../lib/gantt.js';
import { raicesConBarraEncima } from '../lib/separadores.js';
import { derivar, pendientesQueCuelgan } from '../lib/sumas.js';

// Diciembre de 2026: lunes 7.
const AHORA = '2026-12-07T09:00';
const PERSONAS = [
  { id: 'ana', nombre: 'Ana' },
  { id: 'luis', nombre: 'Luis' },
];

// Cuatro raíces: a, con una barra debajo; b; c, también con barra; y d.
// a: a1 (con a11 y a12) y a2. b: b1 y b2. c: c1. d es una raíz sola.
// a2 espera a b1, así que su fecha depende de lo que hay fuera de a.
const ENTREGABLES = [
  { id: 'a', nombre: 'Alfa', separador: true },
  { id: 'a1', padre: 'a', nombre: 'Diseño' },
  { id: 'a11', padre: 'a1', nombre: 'Bocetos', dias: 2, asignados: ['ana'] },
  { id: 'a12', padre: 'a1', nombre: 'Maqueta', dias: 3, asignados: ['luis'], hecho: true },
  { id: 'a2', padre: 'a', nombre: 'Textos', dias: 1, asignados: ['ana'], dependeDe: ['b1'] },
  { id: 'b', nombre: 'Beta' },
  { id: 'b1', padre: 'b', nombre: 'Contrato', dias: 4, asignados: ['ana'] },
  { id: 'b2', padre: 'b', nombre: 'Textos legales', dias: 2, asignados: ['luis'] },
  { id: 'c', nombre: 'Gamma', separador: true },
  { id: 'c1', padre: 'c', nombre: 'Encuesta', dias: 1, asignados: ['luis'] },
  { id: 'd', nombre: 'Delta', dias: 2 },
];

function preparar(entregables = ENTREGABLES) {
  const doc = normalizar({ personas: PERSONAS, entregables });
  const derivados = derivar(doc.entregables);
  return { doc, derivados, programa: programar(doc, derivados, AHORA) };
}

const ordenados = (conjunto) => [...conjunto].sort();

test('idsDelFoco: los entregables enfocados y todo lo que cuelga de ellos', () => {
  const { derivados } = preparar();
  const { indice } = derivados;
  assert.deepEqual(ordenados(idsDelFoco(indice, ['a'])), ['a', 'a1', 'a11', 'a12', 'a2']);
  assert.deepEqual(ordenados(idsDelFoco(indice, ['a', 'c'])), ['a', 'a1', 'a11', 'a12', 'a2', 'c', 'c1'], 'varios árboles a la vez');
  assert.deepEqual(ordenados(idsDelFoco(indice, ['a1'])), ['a1', 'a11', 'a12'], 'vale también para una rama');
  assert.deepEqual(ordenados(idsDelFoco(indice, ['b2', 'd'])), ['b2', 'd'], 'y para hojas');
  assert.deepEqual(ordenados(idsDelFoco(indice, ['a', 'a1'])), ['a', 'a1', 'a11', 'a12', 'a2'], 'una rama dentro de otra enfocada no suma nada');
  assert.deepEqual(ordenados(idsDelFoco(indice, new Set(['d']))), ['d'], 'sirve cualquier colección de ids');
  assert.equal(idsDelFoco(indice, []), null, 'sin foco, nada que restringir');
  assert.equal(idsDelFoco(indice, null), null);
  assert.equal(idsDelFoco(indice, ['no-existe']), null, 'un foco que ya no existe no esconde nada');
  assert.deepEqual(ordenados(idsDelFoco(indice, ['no-existe', 'd'])), ['d'], 'lo que ya no existe no cuenta; lo demás, sí');
});

test('filtrar con foco: solo esos árboles', () => {
  const { derivados } = preparar();
  const { visibles, coincidencias } = filtrar(derivados, { foco: ['b'] });
  assert.deepEqual(ordenados(coincidencias), ['b', 'b1', 'b2']);
  assert.deepEqual(ordenados(visibles), ['b', 'b1', 'b2']);
  assert.deepEqual(ordenados(filtrar(derivados, { foco: ['b', 'd'] }).visibles), ['b', 'b1', 'b2', 'd']);
  assert.deepEqual(ordenados(filtrar(derivados, { foco: [] }).visibles), ordenados(derivados.porId.keys()), 'sin foco se ve todo');
  assert.deepEqual(ordenados(filtrar(derivados).visibles), ordenados(derivados.porId.keys()));
  assert.deepEqual(ordenados(filtrar(derivados, { foco: ['a', 'b', 'c', 'd'] }).visibles), ordenados(derivados.porId.keys()), 'con todas enfocadas, también');
});

test('filtrar con foco en una rama: sus ancestros se ven como contexto', () => {
  const { derivados } = preparar();
  const { visibles, coincidencias } = filtrar(derivados, { foco: ['a1', 'd'] });
  assert.deepEqual(ordenados(coincidencias), ['a1', 'a11', 'a12', 'd']);
  assert.deepEqual(ordenados(visibles), ['a', 'a1', 'a11', 'a12', 'd'], 'la raíz da contexto, como con una búsqueda');
});

test('filtrar con foco se suma a la búsqueda, la persona, el filtro y «Solo pendientes»', () => {
  const { derivados } = preparar();
  // «Textos» está en a y en b: con foco, solo la de lo enfocado.
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos' }).coincidencias), ['a2', 'b2']);
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos', foco: ['a'] }).coincidencias), ['a2']);
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos', foco: ['a', 'c'] }).coincidencias), ['a2']);
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos', foco: ['a', 'b'] }).coincidencias), ['a2', 'b2']);
  assert.deepEqual(ordenados(filtrar(derivados, { persona: 'luis', foco: ['b', 'c'] }).coincidencias), ['b2', 'c1']);
  assert.deepEqual(ordenados(filtrar(derivados, { filtro: 'para-empezar', foco: ['a', 'd'] }).coincidencias), ['a11', 'd'], 'a2 espera a b1');
  assert.ok(!filtrar(derivados, { soloPendientes: true, foco: ['a', 'b'] }).visibles.has('a12'), 'lo hecho sigue fuera');
  assert.equal(filtrar(derivados, { busqueda: 'contrato', foco: ['a', 'c'] }).visibles.size, 0, 'si no queda nada, no queda nada');
});

test('el foco no cuenta como filtro: los árboles enfocados se siguen plegando', () => {
  assert.equal(hayFiltro({ foco: ['a'] }), false);
  assert.equal(hayFiltro({ foco: ['a', 'b'] }), false);
  assert.equal(hayFiltro({ foco: ['a'], busqueda: 'x' }), true);
});

test('separadores con foco: entre las raíces enfocadas, según el documento entero, y nunca al principio ni al final', () => {
  const { doc, derivados } = preparar();
  const barras = (foco) => [...raicesConBarraEncima(doc.entregables, filtrar(derivados, { foco }).visibles)];
  assert.deepEqual(barras([]), ['b', 'd'], 'sin foco, la barra de a separa a b y la de c separa a d');
  assert.deepEqual(barras(['a', 'b']), ['b']);
  assert.deepEqual(barras(['a', 'c']), ['c'], 'la barra de a separa a c aunque b no se vea');
  assert.deepEqual(barras(['b', 'd']), ['d'], 'la de c, que no se ve, separa a b de d');
  assert.deepEqual(barras(['b', 'c']), [], 'la barra de c va debajo de c: tras la última, nada');
  assert.deepEqual(barras(['c', 'd']), ['d']);
  assert.deepEqual(barras(['a']), [], 'con una sola raíz, ninguna barra');
  assert.deepEqual(barras(['c']), []);
});

test('Gantt con foco: mismas fechas que sin él, solo menos filas', () => {
  const { derivados, programa } = preparar();
  const conFoco = filtrar(derivados, { foco: ['a'] });
  const filas = filasPorEntregable(derivados, programa, { visibles: conFoco.visibles, colapsados: new Set(), filtroActivo: false, conBarra: new Set() });
  assert.deepEqual(filas.map((f) => f.id), ['a', 'a1', 'a11', 'a2'], 'lo hecho no tiene barra');
  // El programa se hace siempre con todo: a2 sigue esperando a b1, que no se ve.
  assert.ok(programa.porId.get('a2').inicio >= programa.porId.get('b1').fin);
  const porPersona = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: conFoco.coincidencias, persona: '' });
  assert.deepEqual(porPersona.map((g) => [g.persona, g.hojas]), [['ana', ['a11', 'a2']]], 'en «Por persona», solo las tareas de esa raíz');
});

test('Gantt con dos raíces enfocadas: sus filas, con la barra entre ellas, y las tareas de las dos', () => {
  const { doc, derivados, programa } = preparar();
  const sinFoco = filtrar(derivados);
  const conFoco = filtrar(derivados, { foco: ['a', 'c'] });
  const conBarra = raicesConBarraEncima(doc.entregables, conFoco.visibles);
  const filas = filasPorEntregable(derivados, programa, { visibles: conFoco.visibles, colapsados: new Set(), filtroActivo: false, conBarra });
  assert.deepEqual(filas.map((f) => f.id), ['a', 'a1', 'a11', 'a2', 'c', 'c1']);
  assert.deepEqual(filas.filter((f) => f.separador).map((f) => f.id), ['c']);
  const todas = filasPorEntregable(derivados, programa, { visibles: sinFoco.visibles, colapsados: new Set(), filtroActivo: false, conBarra: new Set() });
  assert.ok(filas.every((f) => todas.some((t) => t.id === f.id)), 'ninguna fila nueva: solo menos');
  const porPersona = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: conFoco.coincidencias, persona: '' });
  assert.deepEqual(porPersona.map((g) => [g.persona, g.hojas]), [['ana', ['a11', 'a2']], ['luis', ['c1']]]);
});

test('ajustarFoco: sin foco no cambia nada', () => {
  const { indice } = preparar().derivados;
  assert.deepEqual(ajustarFoco(indice, []), { foco: [], quitados: [], sumado: null });
  assert.deepEqual(ajustarFoco(indice, null, { seleccion: 'b1' }), { foco: [], quitados: [], sumado: null }, 'nada que sumar: ya se ve todo');
});

test('ajustarFoco: sigue igual mientras exista y lo seleccionado cuelgue de algo enfocado', () => {
  const { indice } = preparar().derivados;
  const igual = (foco, seleccion) => assert.deepEqual(ajustarFoco(indice, foco, { seleccion, soloRaices: true }), { foco, quitados: [], sumado: null }, `${foco} con ${seleccion}`);
  igual(['a', 'c'], null);
  igual(['a', 'c'], 'a');
  igual(['a', 'c'], 'a11');
  igual(['a', 'c'], 'c1');
  igual(['a', 'c'], 'no-existe');
});

test('ajustarFoco: sale solo lo que ya no está o, con soloRaices, ya no es raíz', () => {
  const { indice } = preparar().derivados;
  assert.deepEqual(ajustarFoco(indice, ['a', 'quitada', 'c']), { foco: ['a', 'c'], quitados: ['quitada'], sumado: null }, 'eliminado u oculto');
  assert.deepEqual(ajustarFoco(indice, ['quitada']), { foco: [], quitados: ['quitada'], sumado: null }, 'si no queda nada, se ve todo');
  assert.deepEqual(ajustarFoco(indice, ['a1', 'd']), { foco: ['a1', 'd'], quitados: [], sumado: null }, 'la regla vale para una rama');
  assert.deepEqual(ajustarFoco(indice, ['a1', 'd'], { soloRaices: true }), { foco: ['d'], quitados: ['a1'], sumado: null });
  assert.deepEqual(ajustarFoco(indice, ['a', 'c', 'a']), { foco: ['a', 'c'], quitados: [], sumado: null }, 'sin repetidos');
});

test('ajustarFoco: si lo seleccionado queda fuera, entra su raíz', () => {
  const { indice } = preparar().derivados;
  assert.deepEqual(ajustarFoco(indice, ['a', 'c'], { seleccion: 'b1', soloRaices: true }), { foco: ['a', 'c', 'b'], quitados: [], sumado: 'b' });
  assert.deepEqual(ajustarFoco(indice, ['a'], { seleccion: 'd' }), { foco: ['a', 'd'], quitados: [], sumado: 'd' }, 'una raíz nueva entra ella misma');
  assert.deepEqual(ajustarFoco(indice, ['a1'], { seleccion: 'a2' }), { foco: ['a1', 'a'], quitados: [], sumado: 'a' }, 'con una rama, un hermano suyo trae a la raíz');
  // Primero sale lo que ya no vale, y después se mira la selección.
  assert.deepEqual(ajustarFoco(indice, ['a1', 'c'], { seleccion: 'a11', soloRaices: true }), { foco: ['c', 'a'], quitados: ['a1'], sumado: 'a' });
  assert.deepEqual(ajustarFoco(indice, ['quitada'], { seleccion: 'b1' }), { foco: [], quitados: ['quitada'], sumado: null }, 'si el foco quedó vacío ya se ve todo');
});

test('pendientesQueCuelgan: lo que se da por hecho al marcar una rama', () => {
  const lista = [
    ...ENTREGABLES,
    { id: 'b3', padre: 'b', nombre: 'Ya no', dias: 1, despriorizado: true },
  ];
  const { derivados } = preparar(lista);
  // a1 (pendiente), a11 y a2; a12 ya está hecha.
  assert.equal(pendientesQueCuelgan(derivados, 'a'), 3);
  assert.equal(pendientesQueCuelgan(derivados, 'a1'), 1);
  assert.equal(pendientesQueCuelgan(derivados, 'b'), 2, 'lo despriorizado no cuenta');
  assert.equal(pendientesQueCuelgan(derivados, 'a11'), 0, 'de una hoja no cuelga nada');
});
