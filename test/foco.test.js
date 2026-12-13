import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicar, normalizar, quitarMarcas, validar } from '../lib/arbol.js';
import { alcanceDelFoco, filtrar, hayFiltro, idsDelFoco, marcados } from '../lib/filtros.js';
import { filasPorEntregable, gruposPorPersona } from '../lib/filas-gantt.js';
import { programar } from '../lib/gantt.js';
import { documentoSinPrivados } from '../lib/privado.js';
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

/** El documento con `marcas` marcadas para el foco. */
function preparar(marcas = [], entregables = ENTREGABLES) {
  const doc = normalizar({ personas: PERSONAS, entregables: entregables.map((e) => (marcas.includes(e.id) ? { ...e, enFoco: true } : e)) });
  const derivados = derivar(doc.entregables);
  return { doc, derivados, programa: programar(doc, derivados, AHORA) };
}

const ordenados = (conjunto) => [...conjunto].sort();
const todos = ordenados(ENTREGABLES.map((e) => e.id));

test('enFoco: por defecto false, se valida y viaja con el entregable', () => {
  const { doc } = preparar(['a11']);
  assert.deepEqual(validar(doc), []);
  assert.equal(doc.entregables.find((e) => e.id === 'a11').enFoco, true);
  assert.equal(doc.entregables.find((e) => e.id === 'a1').enFoco, false, 'sin marca en el archivo, sin marca');
  const mala = { ...doc, entregables: doc.entregables.map((e) => (e.id === 'b' ? { ...e, enFoco: 'sí' } : e)) };
  assert.match(validar(mala)[0], /«enFoco» debe ser true o false/);
});

test('marcados e idsDelFoco: lo marcado, de cualquier nivel, y todo lo que cuelga de ello', () => {
  const ids = (marcas) => idsDelFoco(preparar(marcas).derivados.indice);
  assert.deepEqual(marcados(preparar(['d', 'a11', 'b']).derivados.indice), ['a11', 'b', 'd'], 'en el orden del árbol');
  assert.deepEqual(ordenados(ids(['a'])), ['a', 'a1', 'a11', 'a12', 'a2'], 'una raíz');
  assert.deepEqual(ordenados(ids(['a1'])), ['a1', 'a11', 'a12'], 'una rama');
  assert.deepEqual(ordenados(ids(['a11', 'd'])), ['a11', 'd'], 'hojas');
  assert.deepEqual(ordenados(ids(['a', 'a1'])), ['a', 'a1', 'a11', 'a12', 'a2'], 'algo marcado dentro de otro marcado no suma nada');
  assert.equal(ids([]), null, 'sin marcas, nada que restringir');
});

test('alcanceDelFoco: lo del foco y, como contexto, los ancestros de lo marcado', () => {
  const alcance = (marcas) => alcanceDelFoco(preparar(marcas).derivados.indice);
  assert.deepEqual(ordenados(alcance(['a11'])), ['a', 'a1', 'a11']);
  assert.deepEqual(ordenados(alcance(['a1', 'c1'])), ['a', 'a1', 'a11', 'a12', 'c', 'c1']);
  assert.equal(alcance([]), null);
});

test('filtrar con foco: una hoja marcada se ve con sus ancestros atenuados; una rama, con todo lo suyo', () => {
  const { derivados } = preparar(['a11', 'b']);
  const { visibles, coincidencias } = filtrar(derivados, { focoPuesto: true });
  assert.deepEqual(ordenados(coincidencias), ['a11', 'b', 'b1', 'b2']);
  assert.deepEqual(ordenados(visibles), ['a', 'a1', 'a11', 'b', 'b1', 'b2'], 'a y a1 solo dan contexto');
  assert.ok(!visibles.has('a12') && !visibles.has('a2'), 'los hermanos sin marcar no se ven');
  assert.deepEqual(ordenados(filtrar(derivados, { focoPuesto: false }).visibles), todos, 'con el foco quitado, las marcas no esconden nada');
  assert.deepEqual(ordenados(filtrar(derivados).visibles), todos);
  assert.deepEqual(ordenados(filtrar(preparar().derivados, { focoPuesto: true }).visibles), todos, 'un foco sin marcas no esconde nada');
  assert.deepEqual(ordenados(filtrar(preparar(['a', 'b', 'c', 'd']).derivados, { focoPuesto: true }).visibles), todos, 'con todas las raíces marcadas, todo');
});

test('filtrar con foco se suma a la búsqueda, la persona, el filtro y «Solo pendientes»', () => {
  const { derivados } = preparar(['a', 'c1']);
  // «Textos» está en a y en b: con foco, solo la de lo marcado.
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos' }).coincidencias), ['a2', 'b2']);
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos', focoPuesto: true }).coincidencias), ['a2']);
  assert.deepEqual(ordenados(filtrar(derivados, { persona: 'luis', focoPuesto: true }).coincidencias), ['a12', 'c1']);
  assert.deepEqual(ordenados(filtrar(derivados, { filtro: 'para-empezar', focoPuesto: true }).coincidencias), ['a11', 'c1'], 'a2 espera a b1');
  assert.ok(!filtrar(derivados, { soloPendientes: true, focoPuesto: true }).visibles.has('a12'), 'lo hecho sigue fuera');
  assert.equal(filtrar(derivados, { busqueda: 'contrato', focoPuesto: true }).visibles.size, 0, 'si no queda nada, no queda nada');
  // Una hoja marcada que oculta «Solo pendientes» no deja a sus ancestros de contexto.
  assert.equal(filtrar(preparar(['a12']).derivados, { soloPendientes: true, focoPuesto: true }).visibles.size, 0);
});

test('el foco no cuenta como filtro: lo marcado se sigue plegando', () => {
  assert.equal(hayFiltro({ focoPuesto: true }), false);
  assert.equal(hayFiltro({ focoPuesto: true, busqueda: 'x' }), true);
});

test('las marcas no cambian ninguna cuenta', () => {
  const sin = preparar();
  const con = preparar(['a11', 'b', 'c']);
  assert.deepEqual(con.derivados.resumen, sin.derivados.resumen);
  for (const id of todos) assert.deepEqual(con.derivados.porId.get(id).suma, sin.derivados.porId.get(id).suma);
  assert.deepEqual([...con.programa.porId], [...sin.programa.porId], 'el programa del Gantt, igual');
});

test('solo cuentan las marcas del documento a la vista: lo privado oculto no', () => {
  const lista = ENTREGABLES.map((e) => (e.id === 'c' ? { ...e, privado: true } : e));
  const { doc } = preparar(['c1', 'b2'], lista);
  const aLaVista = documentoSinPrivados(doc);
  const derivados = derivar(aLaVista.entregables);
  assert.deepEqual(marcados(derivados.indice), ['b2']);
  assert.deepEqual(ordenados(filtrar(derivados, { focoPuesto: true }).visibles), ['b', 'b2']);
  const soloPrivada = derivar(documentoSinPrivados(preparar(['c1'], lista).doc).entregables);
  assert.equal(idsDelFoco(soloPrivada.indice), null, 'si lo único marcado está oculto, no hay foco');
});

test('separadores con foco: entre las raíces que se ven, según el documento entero', () => {
  const barras = (marcas) => {
    const { doc, derivados } = preparar(marcas);
    return [...raicesConBarraEncima(doc.entregables, filtrar(derivados, { focoPuesto: true }).visibles)];
  };
  assert.deepEqual(barras([]), ['b', 'd'], 'sin marcas, la barra de a separa a b y la de c separa a d');
  assert.deepEqual(barras(['a', 'b']), ['b']);
  assert.deepEqual(barras(['a11', 'c1']), ['c'], 'una raíz de contexto también cuenta: la barra de a separa a c aunque b no se vea');
  assert.deepEqual(barras(['b2', 'd']), ['d'], 'la de c, que no se ve, separa a b de d');
  assert.deepEqual(barras(['b', 'c']), [], 'tras la última, nada');
  assert.deepEqual(barras(['a1']), [], 'con una sola raíz, ninguna barra');
});

test('Gantt con foco: mismas fechas que sin él, solo menos filas', () => {
  const { doc, derivados, programa } = preparar(['a1', 'c1']);
  const conFoco = filtrar(derivados, { focoPuesto: true });
  const conBarra = raicesConBarraEncima(doc.entregables, conFoco.visibles);
  const filas = filasPorEntregable(derivados, programa, { visibles: conFoco.visibles, colapsados: new Set(), filtroActivo: false, conBarra });
  assert.deepEqual(filas.map((f) => f.id), ['a', 'a1', 'a11', 'c', 'c1'], 'lo hecho no tiene barra; a y c, de contexto');
  assert.deepEqual(filas.filter((f) => f.separador).map((f) => f.id), ['c']);
  const todas = filasPorEntregable(derivados, programa, { visibles: filtrar(derivados).visibles, colapsados: new Set(), filtroActivo: false, conBarra: new Set() });
  assert.ok(filas.every((f) => todas.some((t) => t.id === f.id)), 'ninguna fila nueva: solo menos');
  // El programa se hace siempre con todo: a2 sigue esperando a b1, que no se ve.
  assert.ok(programa.porId.get('a2').inicio >= programa.porId.get('b1').fin);
  const porPersona = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: conFoco.coincidencias, persona: '' });
  assert.deepEqual(porPersona.map((g) => [g.persona, g.hojas]), [['ana', ['a11']], ['luis', ['c1']]], 'en «Por persona», solo las tareas de lo marcado');
});

test('duplicar algo marcado: la copia nace sin marca y el original la conserva', () => {
  const { doc } = preparar(['a', 'a1']);
  const { lista, ids } = duplicar(doc.entregables, 'a', (usados) => `x${usados.length}`);
  const porId = new Map(lista.map((e) => [e.id, e]));
  assert.equal(porId.get(ids.get('a')).enFoco, false);
  assert.equal(porId.get(ids.get('a1')).enFoco, false, 'tampoco lo de dentro');
  assert.equal(porId.get('a').enFoco, true);
});

test('quitarMarcas: de una vez, y la misma lista si no había nada que quitar', () => {
  const { doc } = preparar(['a11', 'b', 'd']);
  const lista = quitarMarcas(doc.entregables, ['a11', 'b', 'c']);
  assert.deepEqual(lista.filter((e) => e.enFoco).map((e) => e.id), ['d'], 'solo las pedidas');
  assert.equal(lista.find((e) => e.id === 'c'), doc.entregables.find((e) => e.id === 'c'), 'lo que no cambia es el mismo objeto');
  assert.equal(quitarMarcas(lista, ['c', 'a1']), lista);
});

test('pendientesQueCuelgan: lo que se da por hecho al marcar una rama', () => {
  const lista = [
    ...ENTREGABLES,
    { id: 'b3', padre: 'b', nombre: 'Ya no', dias: 1, despriorizado: true },
  ];
  const { derivados } = preparar([], lista);
  // a1 (pendiente), a11 y a2; a12 ya está hecha.
  assert.equal(pendientesQueCuelgan(derivados, 'a'), 3);
  assert.equal(pendientesQueCuelgan(derivados, 'a1'), 1);
  assert.equal(pendientesQueCuelgan(derivados, 'b'), 2, 'lo despriorizado no cuenta');
  assert.equal(pendientesQueCuelgan(derivados, 'a11'), 0, 'de una hoja no cuelga nada');
});
