import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizar } from '../lib/arbol.js';
import { calendarioDe, habilesEntre } from '../lib/calendario.js';
import { largoDeHoja, programar } from '../lib/gantt.js';
import { derivar } from '../lib/sumas.js';

// Diciembre de 2026: lunes 7, martes 8, miércoles 9, jueves 10, viernes 11, lunes 14.
const AHORA = '2026-12-07T09:00';
const PERSONAS = [
  { id: 'ana', nombre: 'Ana' },
  { id: 'luis', nombre: 'Luis' },
];

const documento = (entregables, extra = {}) => normalizar({ personas: PERSONAS, entregables, ...extra });
const programa = (entregables, extra = {}, ahora = AHORA) => {
  const doc = documento(entregables, extra);
  return programar(doc, derivar(doc.entregables), ahora);
};
/** [inicio, fin] de la barra de `id`. */
const tramo = (g, id) => [g.porId.get(id).inicio, g.porId.get(id).fin];

test('largoDeHoja: sus días, su tamaño o nada', () => {
  assert.deepEqual(largoDeHoja({ dias: 3, tamano: 'grande' }), { tipo: 'definida', dias: 3 });
  assert.deepEqual(largoDeHoja({ dias: 0, tamano: null }), { tipo: 'definida', dias: 0 });
  assert.deepEqual(largoDeHoja({ dias: null, tamano: 'pequeno' }), { tipo: 'estimada', dias: 21 });
  assert.deepEqual(largoDeHoja({ dias: null, tamano: null }), { tipo: 'sin-definir', dias: 0 });
});

test('una hoja sola empieza ya y dura sus días hábiles', () => {
  const g = programa([{ id: 'a', dias: 2 }]);
  assert.deepEqual(g.porId.get('a'), {
    inicio: '2026-12-07T09:00',
    fin: '2026-12-08T18:00',
    tipo: 'definida',
    dias: 2,
    finDeHijos: null,
    estimadoDesde: null,
    motivoDeInicio: null,
    descuadres: [],
  });
  assert.equal(g.inicio, '2026-12-07T09:00');
  assert.equal(g.fin, '2026-12-08T18:00');
  assert.equal(programa([{ id: 'a', dias: 1 }], {}, '2026-12-11T18:30').porId.get('a').inicio, '2026-12-14T09:00', 'empieza en el primer momento hábil');
});

test('lo que va en fila se hace uno detrás de otro, en el orden del árbol', () => {
  const g = programa([
    { id: 'r' },
    { id: 'a', padre: 'r', dias: 1 },
    { id: 'b', padre: 'r', dias: 1.5 },
    { id: 'c', dias: 0.5 },
  ]);
  assert.deepEqual(tramo(g, 'a'), ['2026-12-07T09:00', '2026-12-07T18:00']);
  assert.deepEqual(tramo(g, 'b'), ['2026-12-08T09:00', '2026-12-09T14:00']);
  assert.deepEqual(tramo(g, 'c'), ['2026-12-09T14:00', '2026-12-09T18:00']);
  assert.deepEqual(tramo(g, 'r'), ['2026-12-07T09:00', '2026-12-09T14:00'], 'una rama va de su primera hoja a la última');
  assert.deepEqual(g.porId.get('b').motivoDeInicio, { causa: 'fila', de: 'a' });
  assert.equal(g.porId.get('r').tipo, 'rama');
  assert.equal(g.porId.get('r').finDeHijos, '2026-12-09T14:00');
});

test('lo paralelo empieza a la vez y la fila espera a que termine lo más largo', () => {
  const g = programa([
    { id: 'f', dias: 1 },
    { id: 'p1', dias: 3, paralelizable: true },
    { id: 'p2', dias: 2, paralelizable: true },
  ]);
  assert.deepEqual(tramo(g, 'p1'), ['2026-12-07T09:00', '2026-12-09T18:00']);
  assert.deepEqual(tramo(g, 'p2'), ['2026-12-07T09:00', '2026-12-08T18:00']);
  assert.deepEqual(tramo(g, 'f'), ['2026-12-10T09:00', '2026-12-10T18:00'], 'aunque esté antes en el árbol');
  assert.deepEqual(g.porId.get('f').motivoDeInicio, { causa: 'fila', de: 'p1' });
});

test('una rama paralela tiene su propia fila y por fuera se superpone con lo demás', () => {
  const lista = [
    { id: 'x', dias: 1 },
    { id: 'r', paralelizable: true },
    { id: 'r1', padre: 'r', dias: 1 },
    { id: 'r2', padre: 'r', dias: 2 },
    { id: 'q', padre: 'r', paralelizable: true },
    { id: 'q1', padre: 'q', dias: 0.5 },
    { id: 'y', dias: 2, paralelizable: true },
  ];
  const g = programa(lista);
  assert.deepEqual(tramo(g, 'q1'), ['2026-12-07T09:00', '2026-12-07T14:00'], 'una rama paralela dentro de otra empieza con ella');
  assert.deepEqual(tramo(g, 'r1'), ['2026-12-07T14:00', '2026-12-08T14:00'], 'la fila de la rama espera a lo paralelo de dentro');
  assert.deepEqual(tramo(g, 'r2'), ['2026-12-08T14:00', '2026-12-10T14:00']);
  assert.deepEqual(tramo(g, 'y'), ['2026-12-07T09:00', '2026-12-08T18:00']);
  assert.deepEqual(tramo(g, 'x'), ['2026-12-10T14:00', '2026-12-11T14:00'], 'la fila de fuera espera a la rama entera');
  const d = derivar(documento(lista).entregables);
  assert.equal(habilesEntre(...tramo(g, 'r')), d.porId.get('r').duracion.dias);
  assert.equal(habilesEntre(g.inicio, g.fin), d.resumen.duracion.dias);
});

test('una dependencia adelanta a una hoja en su fila', () => {
  const g = programa([
    { id: 'a', dias: 1, dependeDe: ['c'] },
    { id: 'b', dias: 1 },
    { id: 'c', dias: 2 },
  ]);
  assert.deepEqual(tramo(g, 'c'), ['2026-12-07T09:00', '2026-12-08T18:00']);
  assert.deepEqual(tramo(g, 'a'), ['2026-12-09T09:00', '2026-12-09T18:00']);
  assert.deepEqual(tramo(g, 'b'), ['2026-12-10T09:00', '2026-12-10T18:00']);
  assert.deepEqual(g.porId.get('a').motivoDeInicio, { causa: 'espera', de: 'c' });
});

test('dependencias entre ámbitos y heredadas de una rama', () => {
  const g = programa([
    { id: 'p', paralelizable: true, inicio: '2026-12-09' },
    { id: 'p1', padre: 'p', dias: 1 },
    { id: 'x', dias: 0.5, dependeDe: ['p1'] },
    { id: 'r', dependeDe: ['x'] },
    { id: 'r1', padre: 'r', dias: 1 },
    // Espera a algo de fuera: ya no cuenta como paralela y sus hojas van a la fila de fuera.
    { id: 's', paralelizable: true },
    { id: 's1', padre: 's', dias: 1, dependeDe: ['x'] },
    { id: 'y', dias: 1, paralelizable: true },
  ]);
  assert.deepEqual(tramo(g, 'p1'), ['2026-12-09T09:00', '2026-12-09T18:00']);
  assert.deepEqual(tramo(g, 'x'), ['2026-12-10T09:00', '2026-12-10T14:00']);
  assert.deepEqual(g.porId.get('x').motivoDeInicio, { causa: 'espera', de: 'p1' });
  assert.deepEqual(tramo(g, 'r1'), ['2026-12-10T14:00', '2026-12-11T14:00'], 'la espera de la rama alcanza a sus hojas');
  assert.deepEqual(tramo(g, 's1'), ['2026-12-11T14:00', '2026-12-14T14:00']);
  assert.deepEqual(tramo(g, 'y'), ['2026-12-07T09:00', '2026-12-07T18:00']);
});

test('inicio propio y heredado: no antes de las 9am de ese día', () => {
  const solo = programa([{ id: 'a', dias: 1, inicio: '2026-12-09' }]);
  assert.deepEqual(tramo(solo, 'a'), ['2026-12-09T09:00', '2026-12-09T18:00']);
  assert.deepEqual(solo.porId.get('a').motivoDeInicio, { causa: 'inicio', de: 'a' });

  const heredado = programa([
    { id: 'r', inicio: '2026-12-10' },
    { id: 'r1', padre: 'r', dias: 0.5, inicio: '2026-12-08' },
    { id: 'r2', padre: 'r', dias: 0.5, inicio: '2026-12-14' },
  ]);
  assert.deepEqual(tramo(heredado, 'r1'), ['2026-12-10T09:00', '2026-12-10T14:00'], 'el de la rama es posterior al suyo');
  assert.deepEqual(heredado.porId.get('r1').motivoDeInicio, { causa: 'inicio', de: 'r' });
  assert.deepEqual(tramo(heredado, 'r2'), ['2026-12-14T09:00', '2026-12-14T14:00'], 'gana el propio si es posterior');

  const paralelo = programa([
    { id: 'x', dias: 1 },
    { id: 'p', dias: 1, paralelizable: true, inicio: '2026-12-08' },
  ]);
  assert.deepEqual(tramo(paralelo, 'p'), ['2026-12-08T09:00', '2026-12-08T18:00'], 'lo paralelo también espera a su inicio');
  assert.deepEqual(tramo(paralelo, 'x'), ['2026-12-09T09:00', '2026-12-09T18:00'], 'y la fila, a lo paralelo');

  const anidado = programa([
    { id: 'q', paralelizable: true, inicio: '2026-12-09' },
    { id: 'q1', padre: 'q', dias: 1 },
  ]);
  assert.deepEqual(tramo(anidado, 'q1'), ['2026-12-09T09:00', '2026-12-09T18:00'], 'una rama paralela empieza su ámbito en su inicio');
  assert.equal(programa([{ id: 'a', dias: 1, inicio: '2026-12-01' }]).porId.get('a').inicio, AHORA, 'un inicio que ya pasó no cuenta');
});

test('hoja estimada por su tamaño y hoja sin definir', () => {
  const g = programa([
    { id: 'e', tamano: 'minimo' },
    { id: 's' },
    { id: 'd', dias: 1, tamano: 'grande' },
  ]);
  assert.equal(g.porId.get('e').tipo, 'estimada');
  assert.equal(g.porId.get('e').dias, 5);
  assert.deepEqual(tramo(g, 'e'), ['2026-12-07T09:00', '2026-12-11T18:00']);
  assert.equal(g.porId.get('s').tipo, 'sin-definir');
  assert.equal(g.porId.get('s').dias, 0);
  assert.deepEqual(tramo(g, 's'), ['2026-12-14T09:00', '2026-12-14T09:00'], 'no mide nada');
  assert.equal(g.porId.get('d').tipo, 'definida', 'con días, el tamaño no cuenta');
  assert.deepEqual(tramo(g, 'd'), ['2026-12-14T09:00', '2026-12-14T18:00']);
});

test('una rama sin definir del todo se alarga hasta su tamaño, y eso ven quienes la esperan', () => {
  const lista = (diasDeR2) => [
    { id: 'r', tamano: 'minimo' },
    { id: 'r1', padre: 'r', dias: 2 },
    { id: 'r2', padre: 'r', dias: diasDeR2 },
    { id: 'x', dias: 1 },
    { id: 'p', dias: 1, paralelizable: true },
    { id: 'z', dias: 1, paralelizable: true, dependeDe: ['r'] },
  ];
  const g = programa(lista(null));
  const r = g.porId.get('r');
  assert.equal(r.inicio, '2026-12-08T09:00', 'la fila empieza después de lo paralelo');
  // La hoja sin días no mide nada y queda donde empezaría: la mañana siguiente.
  assert.equal(r.finDeHijos, '2026-12-10T09:00');
  assert.equal(r.estimadoDesde, '2026-12-10T09:00');
  assert.equal(r.fin, '2026-12-14T18:00', 'su inicio más 5 días hábiles');
  assert.deepEqual(r.descuadres, []);
  assert.deepEqual(tramo(g, 'x'), ['2026-12-15T09:00', '2026-12-15T18:00'], 'la fila sigue después del tramo estimado');
  assert.deepEqual(g.porId.get('x').motivoDeInicio, { causa: 'fila', de: 'r' });
  assert.deepEqual(tramo(g, 'z'), ['2026-12-16T09:00', '2026-12-16T18:00'], 'esperar a la rama es esperar a su fin alargado');

  const definida = programa(lista(1)).porId.get('r');
  assert.equal(definida.fin, '2026-12-10T18:00', 'del todo definida, el tamaño no cuenta');
  assert.equal(definida.estimadoDesde, null);

  const conIncompleto = programa([{ id: 'r', tamano: 'minimo', desgloseIncompleto: true }, { id: 'r1', padre: 'r', dias: 1, hecho: true }]).porId.get('r');
  assert.deepEqual([conIncompleto.inicio, conIncompleto.estimadoDesde, conIncompleto.fin], ['2026-12-07T09:00', '2026-12-07T09:00', '2026-12-11T18:00'], 'sin nada pendiente debajo, el tramo estimado es todo');
});

test('una rama paralela alargada por su tamaño retrasa la fila de fuera', () => {
  const g = programa([
    { id: 'p', paralelizable: true, tamano: 'minimo' },
    { id: 'p1', padre: 'p', dias: 1 },
    { id: 'p2', padre: 'p' },
    { id: 'x', dias: 1 },
  ]);
  assert.equal(g.porId.get('p').fin, '2026-12-11T18:00');
  assert.deepEqual(tramo(g, 'x'), ['2026-12-14T09:00', '2026-12-14T18:00']);
});

test('descuadre no-cabe: lo que cuelga de la rama termina después de lo que dice su tamaño', () => {
  const g = programa([
    { id: 'r', tamano: 'minimo' },
    { id: 'r1', padre: 'r', dias: 7 },
    { id: 'r2', padre: 'r' },
  ]);
  const r = g.porId.get('r');
  assert.equal(r.fin, '2026-12-16T09:00', 'la hoja sin días queda donde empezaría, la mañana siguiente');
  assert.equal(r.estimadoDesde, null);
  assert.deepEqual(r.descuadres, [{ tipo: 'no-cabe', tamano: 'minimo', finEsperado: '2026-12-11T18:00', finDeHijos: '2026-12-16T09:00' }]);

  const justo = programa([
    { id: 'r', tamano: 'minimo', fechaTentativa: '2026-12-11T18:00' },
    { id: 'r1', padre: 'r', dias: 5 },
    { id: 'r2', padre: 'r' },
  ]).porId.get('r');
  assert.equal(justo.fin, '2026-12-14T09:00', 'la hoja sin días queda el lunes');
  assert.deepEqual(justo.descuadres, [], 'pero entre el viernes a las 6pm y el lunes a las 9am no hay trabajo: ni se pasa del tamaño ni de la fecha');
});

test('descuadre pasa-su-fecha: termina después de su fecha tentativa', () => {
  const g = programa([
    { id: 'a', dias: 3, fechaTentativa: '2026-12-08T18:00' },
    { id: 'b', dias: 1, fechaTentativa: '2026-12-10T18:00' },
    { id: 'r', fechaTentativa: '2026-12-10T09:00' },
    { id: 'r1', padre: 'r', dias: 0.5 },
  ]);
  assert.deepEqual(g.porId.get('a').descuadres, [{ tipo: 'pasa-su-fecha', fecha: '2026-12-08T18:00', fin: '2026-12-09T18:00' }]);
  assert.deepEqual(g.porId.get('b').descuadres, [], 'termina justo a su hora');
  assert.deepEqual(g.porId.get('r').descuadres, [{ tipo: 'pasa-su-fecha', fecha: '2026-12-10T09:00', fin: '2026-12-11T14:00' }]);
});

test('descuadre arranca-tarde: con inicio propio, empieza otro día por la fila, una espera o un inicio de arriba', () => {
  const g = programa([
    { id: 'a', dias: 2 },
    { id: 'b', dias: 1, inicio: '2026-12-07' },
    { id: 'c', dias: 1, inicio: '2026-12-08', dependeDe: ['e'] },
    { id: 'e', dias: 1 },
    { id: 'r', inicio: '2026-12-21' },
    { id: 'r1', padre: 'r', dias: 1, inicio: '2026-12-14' },
  ]);
  const descuadre = (id) => g.porId.get(id).descuadres.find((d) => d.tipo === 'arranca-tarde');
  assert.deepEqual(descuadre('b'), { tipo: 'arranca-tarde', inicio: '2026-12-07', empieza: '2026-12-09T09:00', causa: 'fila', de: 'a' });
  assert.deepEqual(descuadre('c'), { tipo: 'arranca-tarde', inicio: '2026-12-08', empieza: '2026-12-11T09:00', causa: 'espera', de: 'e' });
  assert.deepEqual(descuadre('r1'), { tipo: 'arranca-tarde', inicio: '2026-12-14', empieza: '2026-12-21T09:00', causa: 'inicio', de: 'r' });
  assert.equal(descuadre('r'), undefined, 'empieza en su inicio');
  assert.equal(descuadre('a'), undefined, 'sin inicio propio no hay descuadre');

  const enFinDeSemana = programa([{ id: 'f', dias: 1, inicio: '2026-12-12' }]);
  assert.equal(enFinDeSemana.porId.get('f').inicio, '2026-12-14T09:00');
  assert.deepEqual(enFinDeSemana.porId.get('f').descuadres, [], 'empezar el lunes por un inicio en sábado es saltar días no hábiles');

  const mismoDia = programa([{ id: 'a', dias: 0.5 }, { id: 'b', dias: 1, inicio: '2026-12-07' }]);
  assert.deepEqual(mismoDia.porId.get('b').descuadres, [], 'empezar más tarde el mismo día no es un descuadre');

  const porEspera = programa([
    { id: 'x', dias: 2, paralelizable: true, asignados: ['ana'] },
    { id: 'y', dias: 1, inicio: '2026-12-07', dependeDe: ['x'] },
  ]);
  assert.deepEqual(porEspera.porId.get('y').descuadres, [{ tipo: 'arranca-tarde', inicio: '2026-12-07', empieza: '2026-12-09T09:00', causa: 'espera', de: 'x' }]);

  const libre = programa([{ id: 'a', dias: 1, inicio: '2026-12-07', asignados: ['ana'] }], { personas: [{ ...PERSONAS[0], libres: [{ desde: '2026-12-07', hasta: '2026-12-08' }] }] });
  assert.equal(libre.porId.get('a').inicio, '2026-12-09T09:00');
  assert.deepEqual(libre.porId.get('a').descuadres, [], 'los días libres de su persona son días no hábiles para ella');
});

test('cruces: hojas definidas de una misma persona que se pisan; las estimadas no cruzan', () => {
  const g = programa([
    { id: 'a', dias: 2, paralelizable: true, asignados: ['ana'] },
    { id: 'b', dias: 1, paralelizable: true, asignados: ['ana', 'luis'] },
    { id: 'c', dias: 1, asignados: ['ana'] },
    { id: 'd', dias: 1, asignados: ['ana'] },
    { id: 'e', tamano: 'grande', paralelizable: true, asignados: ['ana'] },
    { id: 'f', dias: 0, paralelizable: true, asignados: ['ana'] },
    { id: 'g', dias: 3, paralelizable: true, asignados: ['luis'] },
  ]);
  const cruce = { persona: 'ana', hojas: ['a', 'b'], desde: '2026-12-07T09:00', hasta: '2026-12-07T18:00' };
  const deLuis = { persona: 'luis', hojas: ['b', 'g'], desde: '2026-12-07T09:00', hasta: '2026-12-07T18:00' };
  assert.deepEqual(g.cruces, [cruce, deLuis], 'lo que va en fila no se pisa, y lo que no mide nada tampoco');
  assert.deepEqual(g.crucesPorPersona.get('ana'), [cruce]);
  assert.deepEqual(g.crucesPorHoja.get('b'), [cruce, deLuis]);
  assert.equal(g.crucesPorHoja.get('e'), undefined);
  assert.equal(g.crucesPorHoja.get('c'), undefined);
});

test('los días libres alargan la barra de su persona y no la de otra', () => {
  const personas = [
    { id: 'ana', nombre: 'Ana', libres: [{ desde: '2026-12-08', hasta: '2026-12-08', parte: 'dia' }] },
    { id: 'luis', nombre: 'Luis' },
  ];
  const g = programa(
    [
      { id: 'a', dias: 2, paralelizable: true, asignados: ['ana'] },
      { id: 'l', dias: 2, paralelizable: true, asignados: ['luis'] },
      { id: 'al', dias: 2, paralelizable: true, asignados: ['ana', 'luis'] },
      { id: 'n', dias: 2, paralelizable: true },
    ],
    { personas },
  );
  assert.deepEqual(tramo(g, 'a'), ['2026-12-07T09:00', '2026-12-09T18:00']);
  assert.deepEqual(tramo(g, 'l'), ['2026-12-07T09:00', '2026-12-08T18:00']);
  assert.deepEqual(tramo(g, 'al'), ['2026-12-07T09:00', '2026-12-08T18:00'], 'con varias personas avanza mientras alguna esté');
  assert.deepEqual(tramo(g, 'n'), ['2026-12-07T09:00', '2026-12-08T18:00']);
});

test('los feriados alargan todas las barras', () => {
  const g = programa([{ id: 'a', dias: 2 }, { id: 'b', dias: 0.5 }], { feriados: [{ desde: '2026-12-08', hasta: '2026-12-08', parte: 'manana' }] });
  assert.deepEqual(tramo(g, 'a'), ['2026-12-07T09:00', '2026-12-09T14:00']);
  assert.deepEqual(tramo(g, 'b'), ['2026-12-09T14:00', '2026-12-09T18:00']);
  assert.equal(habilesEntre(g.inicio, g.fin, { calendario: calendarioDe({ feriados: [{ desde: '2026-12-08', hasta: '2026-12-08', parte: 'manana' }] }) }), 2.5);
});

test('lo hecho y lo despriorizado no aparece', () => {
  const g = programa([
    { id: 'h', dias: 5, hecho: true },
    { id: 'd', dias: 5, despriorizado: true },
    { id: 'r', hecho: true },
    { id: 'r1', padre: 'r', dias: 3 },
    { id: 'a', dias: 1 },
  ]);
  assert.deepEqual([...g.porId.keys()], ['a']);
  assert.deepEqual(tramo(g, 'a'), ['2026-12-07T09:00', '2026-12-07T18:00']);
  const vacio = programa([{ id: 'h', dias: 1, hecho: true }]);
  assert.equal(vacio.porId.size, 0);
  assert.equal(vacio.fin, vacio.inicio);
});

test('una rama pendiente sin nada pendiente debajo es un punto donde le tocaría empezar', () => {
  const g = programa([
    { id: 'a', dias: 1 },
    { id: 'r', dependeDe: ['a'] },
    { id: 'r1', padre: 'r', dias: 1, hecho: true },
    { id: 'b', dias: 1, dependeDe: ['r'] },
  ]);
  assert.deepEqual(tramo(g, 'r'), ['2026-12-08T09:00', '2026-12-08T09:00']);
  assert.deepEqual(g.porId.get('r').motivoDeInicio, { causa: 'espera', de: 'a' });
  assert.deepEqual(tramo(g, 'b'), ['2026-12-08T09:00', '2026-12-08T18:00']);
});

test('no se cuelga con un bloqueo circular, aunque la validación no lo deje pasar', () => {
  const lista = documento([
    { id: 'a', dias: 1, dependeDe: ['b'] },
    { id: 'b', dias: 1, dependeDe: ['a'] },
  ]).entregables;
  const g = programar({ personas: PERSONAS }, derivar(lista), AHORA);
  assert.equal(g.porId.size, 2);
});

// --- Invariantes: sin inicios, tamaños, feriados, días libres ni dependencias,
// el Gantt dura lo mismo que la duración de la tabla.

/** Un árbol al azar (con semilla, siempre el mismo) de hojas con días y paralelizables, sin nada más. */
function arbolAlAzar(semilla) {
  let estado = semilla;
  const azar = (n) => {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    return estado % n;
  };
  const lista = [];
  const crecer = (padre, profundidad) => {
    const hijos = profundidad === 0 ? 2 + azar(3) : azar(4);
    for (let i = 0; i < hijos; i += 1) {
      const id = `${padre ?? 'n'}.${i}`;
      lista.push({ id, padre, paralelizable: azar(3) === 0, dias: [0, 0.5, 1, 1.5, 2, 3, 0.25][azar(7)], hecho: azar(9) === 0 });
      if (profundidad < 3) crecer(id, profundidad + 1);
    }
  };
  crecer(null, 0);
  return lista;
}

test('invariante: de principio a fin, el Gantt dura lo que dice la duración, y cada rama paralela su duración', () => {
  for (let semilla = 1; semilla <= 60; semilla += 1) {
    for (const ahora of [AHORA, '2026-12-10T15:20', '2026-12-12T11:00']) {
      const doc = documento(arbolAlAzar(semilla));
      const d = derivar(doc.entregables);
      const g = programar(doc, d, ahora);
      assert.equal(habilesEntre(g.inicio, g.fin), d.resumen.duracion.dias, `semilla ${semilla}, ${ahora}`);
      for (const [id, info] of d.porId) {
        if (!info.pendiente || info.esHoja || !info.enParalelo) continue;
        const barra = g.porId.get(id);
        assert.equal(habilesEntre(barra.inicio, barra.fin), info.duracion.dias, `rama ${id}, semilla ${semilla}`);
      }
    }
  }
});

test('el ejemplo se programa sin errores, también con feriados, días libres, inicios y tamaños', async () => {
  const doc = normalizar(JSON.parse(await readFile(new URL('../ejemplo/entregables.ejemplo.json', import.meta.url), 'utf8')));
  const g = programar(doc, derivar(doc.entregables), '2026-12-10T10:00');
  assert.ok(g.porId.size > 0);
  assert.ok(g.fin >= g.inicio);

  const conTodo = {
    ...doc,
    feriados: [{ desde: '2026-12-24', hasta: '2026-12-25', parte: 'dia' }, { desde: '2026-12-31', hasta: '2026-12-31', parte: 'tarde' }],
    personas: doc.personas.map((p) => ({ ...p, libres: [{ desde: '2026-12-28', hasta: '2027-01-08', parte: 'dia' }] })),
    entregables: doc.entregables.map((e, i) => ({ ...e, inicio: i % 4 === 0 ? '2027-01-04' : null, tamano: ['minimo', 'pequeno', 'mediano', 'grande', null][i % 5] })),
  };
  const otro = programar(conTodo, derivar(conTodo.entregables), '2026-12-10T10:00');
  assert.equal(otro.porId.size, g.porId.size);
  for (const barra of otro.porId.values()) assert.ok(barra.inicio <= barra.fin);
});

test('rinde con cientos de entregables grandes', () => {
  const lista = [];
  for (let r = 0; r < 30; r += 1) {
    lista.push({ id: `r${r}`, paralelizable: r % 3 === 0, tamano: 'grande', desgloseIncompleto: true });
    for (let h = 0; h < 10; h += 1) lista.push({ id: `r${r}h${h}`, padre: `r${r}`, tamano: 'grande', asignados: [h % 2 ? 'ana' : 'luis'], paralelizable: h % 4 === 0 });
  }
  const feriados = [{ desde: '2027-01-01', hasta: '2027-01-01', parte: 'dia' }, { desde: '2027-12-24', hasta: '2027-12-31', parte: 'dia' }];
  const personas = [{ id: 'ana', nombre: 'Ana', libres: [{ desde: '2027-08-01', hasta: '2027-08-31', parte: 'dia' }] }, { id: 'luis', nombre: 'Luis' }];
  const antes = performance.now();
  const g = programa(lista, { feriados, personas });
  assert.equal(g.porId.size, 330);
  assert.ok(performance.now() - antes < 2000, `tardó ${Math.round(performance.now() - antes)} ms`);
});
