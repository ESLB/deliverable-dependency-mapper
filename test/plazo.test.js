import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completar } from '../lib/arbol.js';
import { calendarioDe } from '../lib/calendario.js';
import { plazosDe } from '../lib/plazo.js';
import { derivar } from '../lib/sumas.js';

// El 10 de diciembre de 2026 es jueves. A las 9am quedan 2 días hábiles hasta el viernes a las 6pm.
const AHORA = '2026-12-10T09:00';
const VIERNES = '2026-12-11T18:00';
const plazos = (lista, ahora = AHORA) => plazosDe(derivar(lista.map(completar)), ahora);

test('plazo: solo lo pendiente con fecha tiene plazo', () => {
  const p = plazos([
    { id: 'a', dias: 1 },
    { id: 'b', dias: 1, fechaTentativa: VIERNES, hecho: true },
    { id: 'c', dias: 1, fechaTentativa: VIERNES, despriorizado: true },
    { id: 'd', dias: 1, fechaTentativa: VIERNES },
  ]);
  assert.deepEqual([...p.keys()], ['d']);
});

test('plazo: llega, justo y no llega según lo que falta y los días hábiles que quedan', () => {
  const de = (dias) => plazos([{ id: 'a', dias, fechaTentativa: VIERNES }]).get('a');
  assert.deepEqual(de(1), { estado: 'llega', habiles: 2, necesita: 1, holgura: 1, esMinimo: false, porEspera: false });
  assert.equal(de(1.5).estado, 'justo', 'menos de un día de margen');
  assert.equal(de(2).estado, 'justo');
  assert.deepEqual(de(3), { estado: 'no-llega', habiles: 2, necesita: 3, holgura: -1, esMinimo: false, porEspera: false });
});

test('plazo: una fecha que ya pasó está vencida', () => {
  const p = plazos([{ id: 'a', dias: 0, fechaTentativa: '2026-12-09T18:00' }]).get('a');
  assert.equal(p.estado, 'vencida');
  assert.equal(p.habiles, 0);
});

test('plazo: sin definir no se sabe si llega, salvo que ya no llegue con lo que hay', () => {
  const p = plazos([
    { id: 'a', fechaTentativa: VIERNES },
    { id: 'r', fechaTentativa: VIERNES },
    { id: 'r1', padre: 'r', dias: 1 },
    { id: 'r2', padre: 'r' },
    { id: 's', fechaTentativa: VIERNES },
    { id: 's1', padre: 's', dias: 3 },
    { id: 's2', padre: 's' },
    { id: 't', fechaTentativa: VIERNES, desgloseIncompleto: true },
    { id: 't1', padre: 't', dias: 1 },
  ]);
  assert.equal(p.get('a').estado, 'por-definir');
  assert.equal(p.get('r').estado, 'por-definir');
  assert.equal(p.get('r').esMinimo, true);
  assert.equal(p.get('s').estado, 'no-llega', 'con lo definido ya no cabe');
  assert.equal(p.get('t').estado, 'por-definir', 'le faltan hojas por identificar');
});

test('plazo: una rama necesita su duración, no la suma de su esfuerzo', () => {
  const rama = (paralelizable) => [
    { id: 'p', fechaTentativa: VIERNES },
    { id: 'a', padre: 'p', dias: 2, paralelizable },
    { id: 'b', padre: 'p', dias: 1.5, paralelizable },
  ];
  assert.equal(plazos(rama(false)).get('p').estado, 'no-llega');
  assert.equal(plazos(rama(false)).get('p').necesita, 3.5);
  assert.equal(plazos(rama(true)).get('p').estado, 'justo');
  assert.equal(plazos(rama(true)).get('p').necesita, 2);
});

test('plazo: lo que espera a otra cosa necesita también lo que tarda esa otra', () => {
  const p = plazos([
    { id: 'a', dias: 1.5 },
    { id: 'b', dias: 1, fechaTentativa: VIERNES, dependeDe: ['a'] },
    { id: 'r', fechaTentativa: VIERNES, dependeDe: ['a'] },
    { id: 'r1', padre: 'r', dias: 0.25 },
  ]);
  assert.deepEqual(p.get('b'), { estado: 'no-llega', habiles: 2, necesita: 2.5, holgura: -0.5, esMinimo: false, porEspera: true });
  assert.equal(p.get('r').necesita, 1.75, 'la espera de la rama alcanza a sus hojas');
  assert.equal(p.get('r').porEspera, true);
});

test('plazo: de hoy cuenta lo que queda de jornada', () => {
  const lista = [{ id: 'a', dias: 0.5, fechaTentativa: '2026-12-10T18:00' }];
  assert.equal(plazos(lista, '2026-12-10T09:00').get('a').estado, 'justo');
  assert.equal(plazos(lista, '2026-12-10T16:00').get('a').estado, 'no-llega');
  assert.equal(plazos(lista, '2026-12-10T16:00').get('a').habiles, 0.25);
});

test('plazo: los feriados no cuentan como días hábiles; los días libres de las personas, sí', () => {
  const lista = [{ id: 'a', dias: 1.5, fechaTentativa: VIERNES, asignados: ['ana'] }].map(completar);
  const derivados = derivar(lista);
  const calendario = calendarioDe({
    feriados: [{ desde: '2026-12-11', hasta: '2026-12-11', parte: 'manana' }],
    personas: [{ id: 'ana', nombre: 'Ana', libres: [{ desde: '2026-12-10', hasta: '2026-12-11', parte: 'dia' }] }],
  });
  assert.equal(plazosDe(derivados, AHORA).get('a').estado, 'justo', 'sin calendario, 2 días hábiles');
  const conFeriado = plazosDe(derivados, AHORA, calendario).get('a');
  assert.equal(conFeriado.habiles, 1.5);
  assert.equal(conFeriado.estado, 'justo');
  assert.equal(plazosDe(derivar([{ ...lista[0], dias: 1.75 }]), AHORA, calendario).get('a').estado, 'no-llega');
});
