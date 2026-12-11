import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completar, normalizar, validar } from '../lib/arbol.js';
import { MAXIMO_DE_REPASOS, anotarDias, anotarRepaso, cambiosDesde, darPorRevisado, hojasPorRepasar, lineaDeRepaso } from '../lib/repaso.js';
import { derivar } from '../lib/sumas.js';

const AHORA = '2026-12-10T16:40';
const DESPUES = '2026-12-14T09:15';
const lista = (...entregables) => entregables.map(completar);
const doc = (...entregables) => normalizar({ entregables });
const porId = (entregables, id) => entregables.find((e) => e.id === id);

test('anotar días: en una hoja son los que faltan, la dejan revisada y fijan la estimación inicial', () => {
  let l = lista({ id: 'a' });
  l = anotarDias(l, 'a', 5, AHORA);
  assert.deepEqual([porId(l, 'a').dias, porId(l, 'a').estimacionInicial, porId(l, 'a').revisadoEl], [5, 5, AHORA]);
  l = anotarDias(l, 'a', 3, DESPUES);
  assert.deepEqual([porId(l, 'a').dias, porId(l, 'a').estimacionInicial, porId(l, 'a').revisadoEl], [3, 5, DESPUES], 'la estimación inicial ya no se mueve');
  l = anotarDias(l, 'a', null, DESPUES);
  assert.deepEqual([porId(l, 'a').dias, porId(l, 'a').estimacionInicial], [null, 5]);
});

test('anotar días: una hoja que ya tenía días conserva ese número como estimación inicial', () => {
  const l = anotarDias(lista({ id: 'a', dias: 6 }), 'a', 4, AHORA);
  assert.deepEqual([porId(l, 'a').dias, porId(l, 'a').estimacionInicial], [4, 6]);
});

test('anotar días: sin cambio no toca nada, y no modifica la lista que recibe', () => {
  const original = lista({ id: 'a', dias: 6 });
  assert.equal(anotarDias(original, 'a', 6, AHORA), original);
  anotarDias(original, 'a', 2, AHORA);
  assert.equal(original[0].dias, 6);
  assert.equal(original[0].revisadoEl, null);
});

test('anotar días: en una rama son solo un objetivo', () => {
  const l = anotarDias(lista({ id: 'p' }, { id: 'h', padre: 'p', dias: 1 }), 'p', 10, AHORA);
  assert.deepEqual([porId(l, 'p').dias, porId(l, 'p').estimacionInicial, porId(l, 'p').revisadoEl], [10, null, null]);
});

test('anotar días: rechaza lo que no es un número de días y el entregable que no existe', () => {
  assert.throws(() => anotarDias(lista({ id: 'a' }), 'a', -1, AHORA), /«dias»/);
  assert.throws(() => anotarDias(lista({ id: 'a' }), 'zzz', 1, AHORA), /No existe/);
});

test('dar por revisado: anota el momento y deja los días como estaban', () => {
  const l = darPorRevisado(lista({ id: 'a', dias: 6 }), 'a', AHORA);
  assert.deepEqual([porId(l, 'a').dias, porId(l, 'a').estimacionInicial, porId(l, 'a').revisadoEl], [6, null, AHORA]);
});

test('hojas por repasar: las pendientes, de la fecha más cercana a la más lejana y al final las que no tienen', () => {
  const derivados = derivar(
    lista(
      { id: 'p', fechaTentativa: '2026-12-01T09:00' },
      { id: 'sin-fecha', padre: 'p', dias: 1 },
      { id: 'lejos', padre: 'p', dias: 1, fechaTentativa: '2027-01-20T18:00' },
      { id: 'hecha', padre: 'p', dias: 1, fechaTentativa: '2026-12-02T09:00', hecho: true },
      { id: 'cerca', padre: 'p', dias: 1, fechaTentativa: '2026-12-15T14:00' },
      { id: 'fuera', padre: 'p', dias: 1, fechaTentativa: '2026-12-03T09:00', despriorizado: true },
      { id: 'cerca-2', padre: 'p', fechaTentativa: '2026-12-15T14:00' },
      { id: 'otra-sin-fecha', dias: 2 },
    ),
  );
  assert.deepEqual(hojasPorRepasar(derivados), ['cerca', 'cerca-2', 'lejos', 'sin-fecha', 'otra-sin-fecha']);
});

test('repaso: el primero no tiene con qué comparar y deja la foto de las hojas pendientes', () => {
  const antes = doc({ id: 'p' }, { id: 'a', padre: 'p', dias: 5 }, { id: 'b', padre: 'p' }, { id: 'c', padre: 'p', dias: 2, hecho: true }, { id: 'd', padre: 'p', dias: 3, despriorizado: true });
  const despues = anotarRepaso(antes, AHORA);
  assert.deepEqual(despues.repasos, [{ fecha: AHORA, faltan: 5, sinDefinir: 1, hechos: 2, despriorizados: 3, avance: null, reestimacion: null, alcance: null }]);
  assert.deepEqual(despues.fotoDeRepaso, { fecha: AHORA, hojas: { a: 5, b: null } });
  assert.deepEqual(validar(despues), []);
  assert.deepEqual(antes.repasos, [], 'no modifica el documento que recibe');
  assert.equal(antes.fotoDeRepaso, null);
});

test('cambios desde la foto: avance, reestimación y alcance, cada cosa en su sitio', () => {
  const foto = { hojas: { baja: 5, sube: 2, igual: 1, hecha: 4, definida: null, indefinida: 3, despriorizada: 6, eliminada: 2, desglosada: 5, 'rama-hecha': 1 } };
  const ahora = derivar(
    lista(
      { id: 'baja', dias: 3 },
      { id: 'sube', dias: 3.5 },
      { id: 'igual', dias: 1 },
      { id: 'hecha', dias: 4, hecho: true },
      { id: 'definida', dias: 2 },
      { id: 'indefinida' },
      { id: 'despriorizada', dias: 6, despriorizado: true },
      { id: 'desglosada' },
      { id: 'hija-1', padre: 'desglosada', dias: 4 },
      { id: 'hija-2', padre: 'desglosada', dias: 3 },
      { id: 'rama-hecha', hecho: true },
      { id: 'hija-3', padre: 'rama-hecha', dias: 9 },
      { id: 'nueva', dias: 1.5 },
      { id: 'nueva-sin-definir' },
    ),
  );
  // avance: baja 2 + hecha 4 + rama-hecha 1. reestimación: sube 1,5 + definida 2 - indefinida 3.
  // alcance: -despriorizada 6 - eliminada 2 - desglosada 5 + hijas 7 + nueva 1,5.
  assert.deepEqual(cambiosDesde(foto, ahora), { avance: 7, reestimacion: 0.5, alcance: -4.5 });
});

test('repaso: lo que falta ahora es lo de la foto más reestimación y alcance, menos avance', () => {
  let d = doc({ id: 'a', dias: 5 }, { id: 'b', dias: 8 }, { id: 'c' }, { id: 'd', dias: 2 });
  d = anotarRepaso(d, AHORA);
  d = { ...d, entregables: anotarDias(anotarDias(d.entregables, 'a', 2, DESPUES), 'b', 9.5, DESPUES) };
  d = { ...d, entregables: [...d.entregables.filter((e) => e.id !== 'd'), completar({ id: 'e', dias: 4 }), completar({ id: 'f' })] };
  const linea = lineaDeRepaso(d, DESPUES);
  assert.deepEqual(linea, { fecha: DESPUES, faltan: 15.5, sinDefinir: 2, hechos: 0, despriorizados: 0, avance: 3, reestimacion: 1.5, alcance: 2 });
  const anterior = d.repasos.at(-1);
  assert.equal(linea.faltan - anterior.faltan, linea.reestimacion + linea.alcance - linea.avance);

  d = anotarRepaso(d, DESPUES);
  assert.equal(d.repasos.length, 2);
  assert.deepEqual(d.fotoDeRepaso, { fecha: DESPUES, hojas: { a: 2, b: 9.5, c: null, e: 4, f: null } }, 'la foto es solo la del último');
  assert.deepEqual(lineaDeRepaso(d, DESPUES), { ...linea, avance: 0, reestimacion: 0, alcance: 0 }, 'sin cambios desde la foto, todo queda en 0');
});

test('repaso: un documento sin repasos ni foto se anota igual', () => {
  const sinNada = { version: 1, revision: 0, personas: [], entregables: lista({ id: 'a', dias: 1 }) };
  assert.equal(anotarRepaso(sinNada, AHORA).repasos.length, 1);
});

test('repaso: se conservan los últimos y se van los más antiguos', () => {
  const linea = (i) => ({ fecha: AHORA, faltan: i, sinDefinir: 0, hechos: 0, despriorizados: 0, avance: null, reestimacion: null, alcance: null });
  const lleno = { ...doc({ id: 'a', dias: 1 }), repasos: Array.from({ length: MAXIMO_DE_REPASOS }, (_, i) => linea(i + 100)) };
  const despues = anotarRepaso(lleno, DESPUES);
  assert.equal(despues.repasos.length, MAXIMO_DE_REPASOS);
  assert.equal(despues.repasos[0].faltan, 101);
  assert.equal(despues.repasos.at(-1).fecha, DESPUES);
});
