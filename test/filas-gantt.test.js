import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../lib/arbol.js';
import { calendarioDe } from '../lib/calendario.js';
import { filtrar } from '../lib/filtros.js';
import {
  aproximadoDe,
  filasPorEntregable,
  globoDeBarra,
  gruposPorPersona,
  textoDeCruce,
  textoDeDescuadre,
  textoDeHabiles,
  textoDeHora,
  textoDeMotivo,
  textoDeTramo,
} from '../lib/filas-gantt.js';
import { programar } from '../lib/gantt.js';
import { derivar } from '../lib/sumas.js';

// Diciembre de 2026: lunes 7, martes 8, miércoles 9, jueves 10, viernes 11, lunes 14.
const AHORA = '2026-12-07T09:00';
const PERSONAS = [
  { id: 'ana', nombre: 'Ana' },
  { id: 'luis', nombre: 'Luis' },
];

function preparar(entregables, extra = {}) {
  const doc = normalizar({ personas: PERSONAS, entregables, ...extra });
  const derivados = derivar(doc.entregables);
  return { doc, derivados, programa: programar(doc, derivados, AHORA) };
}

const vista = (derivados, ui = {}) => {
  const { visibles } = filtrar(derivados, ui);
  return { visibles, colapsados: new Set(ui.colapsados ?? []), filtroActivo: Boolean(ui.busqueda || ui.persona), conBarra: new Set() };
};

test('filas por entregable: las de Gestión, en su orden, sin lo hecho ni lo despriorizado', () => {
  const { derivados, programa } = preparar([
    { id: 'r', nombre: 'Rama' },
    { id: 'a', padre: 'r', nombre: 'Uno', dias: 1 },
    { id: 'h', padre: 'r', nombre: 'Hecha', dias: 1, hecho: true },
    { id: 'd', padre: 'r', nombre: 'Despriorizada', dias: 1, despriorizado: true },
    { id: 'q', padre: 'r', nombre: 'Sub' },
    { id: 'q1', padre: 'q', nombre: 'Dos', dias: 1 },
    { id: 'x', nombre: 'Hecha entera', hecho: true },
    { id: 'x1', padre: 'x', dias: 1 },
    { id: 's', nombre: 'Suelta', dias: 2 },
  ]);
  const filas = filasPorEntregable(derivados, programa, vista(derivados));
  assert.deepEqual(filas.map((f) => [f.id, f.nivel, f.plegable]), [['r', 0, true], ['a', 1, false], ['q', 1, true], ['q1', 2, false], ['s', 0, false]]);

  const plegada = filasPorEntregable(derivados, programa, vista(derivados, { colapsados: ['q'] }));
  assert.deepEqual(plegada.map((f) => f.id), ['r', 'a', 'q', 's']);
  assert.equal(plegada[2].plegado, true);

  const buscando = filasPorEntregable(derivados, programa, vista(derivados, { busqueda: 'dos', colapsados: ['r'] }));
  assert.deepEqual(buscando.map((f) => f.id), ['r', 'q', 'q1'], 'con una búsqueda, lo que coincide con sus ancestros y sin plegar');
});

test('filas por entregable: una rama sin nada pendiente a la vista debajo no se pliega', () => {
  const { derivados, programa } = preparar([{ id: 'r' }, { id: 'r1', padre: 'r', dias: 1, hecho: true }]);
  const [fila] = filasPorEntregable(derivados, programa, { ...vista(derivados, { colapsados: ['r'] }) });
  assert.deepEqual(fila, { id: 'r', nivel: 0, plegable: false, plegado: false, separador: false });
});

test('grupos por persona: en orden, «Sin asignar» al final y cada hoja por su inicio', () => {
  const { derivados, programa } = preparar([
    { id: 'r', asignados: ['ana'] },
    { id: 'a', padre: 'r', nombre: 'A', dias: 2, paralelizable: true, asignados: ['ana'] },
    { id: 'b', padre: 'r', nombre: 'B', dias: 1, paralelizable: true, asignados: ['ana', 'luis'] },
    { id: 'c', nombre: 'C', dias: 1 },
    { id: 'h', nombre: 'H', dias: 1, hecho: true, asignados: ['luis'] },
  ]);
  const grupos = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: filtrar(derivados).coincidencias, persona: '' });
  assert.deepEqual(
    grupos.map((g) => [g.persona, g.nombre, g.hojas]),
    [['ana', 'Ana', ['a', 'b']], ['luis', 'Luis', ['b']], [null, 'Sin asignar', ['c']]],
    'la rama no sale: solo hojas; a y b empiezan a la vez y van en el orden del árbol',
  );
  assert.equal(grupos[0].cruces, 1, 'a y b se pisan');

  const deLuis = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: filtrar(derivados, { persona: 'luis' }).coincidencias, persona: 'luis' });
  assert.deepEqual(deLuis.map((g) => [g.persona, g.hojas]), [['luis', ['b']]], 'con el filtro de persona, solo su grupo');

  const buscando = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: filtrar(derivados, { busqueda: 'c' }).coincidencias, persona: '' });
  assert.deepEqual(buscando.map((g) => g.nombre), ['Sin asignar'], 'los grupos vacíos no salen');
});

test('textos: hora, tramo y días hábiles', () => {
  assert.deepEqual([540, 840, 1080, 675, 720].map(textoDeHora), ['9am', '2pm', '6pm', '11:15am', '12pm']);
  assert.equal(textoDeTramo('2026-12-14T09:00', '2026-12-24T18:00', 2026), 'lun 14 dic → jue 24 dic');
  assert.equal(textoDeTramo('2026-12-14T14:00', '2026-12-24T14:00', 2026), 'lun 14 dic 2pm → jue 24 dic 2pm');
  assert.equal(textoDeTramo('2026-12-28T09:00', '2027-01-08T18:00', 2026), 'lun 28 dic → vie 8 ene 2027');
  assert.equal(textoDeTramo('2026-12-14T09:00', '2026-12-14T18:00', 2026), 'lun 14 dic', 'un día entero');
  assert.equal(textoDeTramo('2026-12-14T14:00', '2026-12-14T18:00', 2026), 'lun 14 dic, 2pm → 6pm');
  assert.equal(textoDeTramo('2026-12-14T09:00', '2026-12-14T09:00', 2026), 'lun 14 dic', 'sin largo');
  assert.deepEqual([1, 6, 0.5].map(textoDeHabiles), ['1 día hábil', '6 días hábiles', '0,5 días hábiles']);
  assert.equal(aproximadoDe('pequeno'), '≈ 1 mes');
});

test('textos: por qué empieza ahí, cada descuadre y cada cruce', () => {
  const { derivados, programa } = preparar([
    { id: 'a', nombre: 'Antes', dias: 2, asignados: ['ana'] },
    { id: 'b', nombre: 'Después', dias: 1, inicio: '2026-12-07', fechaTentativa: '2026-12-08T18:00' },
    { id: 'r', nombre: 'Grande', tamano: 'minimo', inicio: '2026-12-21' },
    { id: 'r1', padre: 'r', nombre: 'Larga', dias: 7, inicio: '2026-12-14' },
    { id: 'r2', padre: 'r' },
    { id: 'p', nombre: 'Paralela', dias: 1, paralelizable: true, asignados: ['ana'] },
  ]);
  const { indice } = derivados;
  const b = programa.porId.get('b');
  assert.equal(textoDeMotivo(b.motivoDeInicio, 'b', indice, 2026), 'Empieza ahí porque hace fila detrás de «Antes».');
  assert.equal(textoDeMotivo(programa.porId.get('r').motivoDeInicio, 'r', indice, 2026), 'No empieza antes del lun 21 dic: es su inicio.');
  assert.equal(textoDeMotivo(programa.porId.get('r1').motivoDeInicio, 'r1', indice, 2026), 'No empieza antes del lun 21 dic: es el inicio de «Grande».');
  assert.equal(textoDeMotivo(null, 'a', indice, 2026), null);

  const textos = (id) => programa.porId.get(id).descuadres.map((d) => textoDeDescuadre(d, indice, 2026));
  assert.deepEqual(textos('b'), [
    'Empieza tarde: su inicio es el lun 7 dic, pero empieza el jue 10 dic porque hace fila detrás de «Antes».',
    'Pasa de su fecha: termina el jue 10 dic y su fecha tentativa es el mar 8 dic 6pm.',
  ]);
  assert.deepEqual(textos('r1'), ['Empieza tarde: su inicio es el lun 14 dic, pero empieza el lun 21 dic porque manda el inicio de «Grande», que es posterior.']);
  assert.deepEqual(textos('r'), ['No cabe en su tamaño (≈ 1 semana): por él terminaría el vie 25 dic, pero lo que cuelga de él termina el mié 30 dic.']);

  const paralelas = preparar([
    { id: 'p', nombre: 'Paralela', dias: 1, paralelizable: true, asignados: ['ana'] },
    { id: 'q', nombre: 'Otra', dias: 0.5, paralelizable: true, asignados: ['ana'] },
  ]);
  const [cruce] = paralelas.programa.crucesPorHoja.get('p');
  assert.equal(textoDeCruce(cruce, 'p', paralelas.derivados.indice, (id) => (id === 'ana' ? 'Ana' : id), 2026), 'Se cruza con «Otra» (Ana) el lun 7 dic, 9am → 2pm.');
  assert.equal(
    textoDeCruce({ persona: 'ana', hojas: ['a', 'p'], desde: '2026-12-07T14:00', hasta: '2026-12-09T18:00' }, 'a', indice, () => 'Ana', 2026),
    'Se cruza con «Paralela» (Ana) del lun 7 dic 2pm al mié 9 dic.',
  );
});

test('globo: todo lo que se sabe de una barra, con los avisos marcados', () => {
  const { doc, derivados, programa } = preparar([
    { id: 'a', nombre: 'Antes', dias: 2, asignados: ['ana', 'luis'] },
    { id: 'e', nombre: 'Estimada', tamano: 'pequeno', fechaTentativa: '2026-12-11T18:00' },
    { id: 's', nombre: '  ' },
    { id: 'r', nombre: 'Rama', tamano: 'minimo' },
    { id: 'r1', padre: 'r', dias: 1, asignados: ['luis'] },
    { id: 'r2', padre: 'r' },
  ]);
  const globo = (id) =>
    globoDeBarra({ id, barra: programa.porId.get(id), derivados, cruces: programa.crucesPorHoja.get(id), calendario: calendarioDe(doc), nombreDePersona: (p) => ({ ana: 'Ana', luis: 'Luis' })[p], anioActual: 2026 });

  assert.deepEqual(globo('a'), { titulo: 'Antes', lineas: [{ texto: 'lun 7 dic → mar 8 dic.' }, { texto: '2 días hábiles.' }, { texto: 'Personas: Ana, Luis.' }] });
  assert.deepEqual(globo('e').lineas, [
    { texto: 'mié 9 dic → mié 6 ene 2027.' },
    { texto: 'Estimado por su tamaño (≈ 1 mes): no es una fecha.' },
    { texto: 'Empieza ahí porque hace fila detrás de «Antes».' },
    { texto: 'Fecha tentativa: vie 11 dic 6pm.' },
    { texto: 'Pasa de su fecha: termina el mié 6 ene 2027 y su fecha tentativa es el vie 11 dic 6pm.', alerta: true },
  ]);
  const sinDefinir = globo('s');
  assert.equal(sinDefinir.titulo, '(sin nombre)');
  assert.deepEqual(sinDefinir.lineas.slice(0, 2), [{ texto: 'Empezaría el jue 7 ene 2027.' }, { texto: 'Sin días ni tamaño: no se sabe cuánto dura.' }]);
  assert.deepEqual(globo('r').lineas.slice(0, 3), [
    { texto: 'jue 7 ene 2027 → mié 13 ene 2027.' },
    { texto: '5 días hábiles de principio a fin.' },
    { texto: 'Desde el vie 8 ene 2027, estimado por su tamaño (≈ 1 semana): no es una fecha.' },
  ]);
  assert.ok(globo('r').lineas.some((l) => l.texto === 'En lo que cuelga: Luis.'));
});

test('globo: de muchos cruces cuenta los primeros y cuántos más hay', () => {
  const lista = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, nombre: `P${i}`, dias: 1, paralelizable: true, asignados: ['ana'] }));
  const { doc, derivados, programa } = preparar(lista);
  const { lineas } = globoDeBarra({ id: 'p0', barra: programa.porId.get('p0'), derivados, cruces: programa.crucesPorHoja.get('p0'), calendario: calendarioDe(doc), nombreDePersona: () => 'Ana', anioActual: 2026 });
  const alertas = lineas.filter((l) => l.alerta).map((l) => l.texto);
  assert.equal(alertas.length, 4);
  assert.equal(alertas[0], 'Se cruza con «P1» (Ana) el lun 7 dic.');
  assert.equal(alertas[3], 'Y se cruza con 2 más.');
});
