import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completar, validar } from '../lib/arbol.js';
import { exportarMarkdown } from '../lib/markdown.js';
import { cargaPorPersona } from '../lib/personas.js';
import { documentoSinPrivados, esRaizPrivada, idsPrivados } from '../lib/privado.js';
import { lineaDeRepaso } from '../lib/repaso.js';
import { derivar } from '../lib/sumas.js';

// a ─── a1 (4 d, espera a s1)
// s (privada) ─┬─ s1 (3 d)
//              └─ s2 ─── s2x (sin estimar, espera a a1)
// b (2 d)
const base = () =>
  [
    { id: 'a', nombre: 'A' },
    { id: 'a1', padre: 'a', nombre: 'A1', dias: 4, dependeDe: ['s1'], asignados: ['ana'] },
    { id: 's', nombre: 'Secreto', privado: true },
    { id: 's1', padre: 's', nombre: 'S1', dias: 3, asignados: ['ana'] },
    { id: 's2', padre: 's', nombre: 'S2' },
    { id: 's2x', padre: 's2', nombre: 'S2X', dependeDe: ['a1'] },
    { id: 'b', nombre: 'B', dias: 2 },
  ].map(completar);

const doc = (cambios = {}) => ({ version: 1, revision: 0, personas: [{ id: 'ana', nombre: 'Ana' }], entregables: base(), repasos: [], fotoDeRepaso: null, ...cambios });

test('idsPrivados: la raíz privada y todo lo que cuelga de ella', () => {
  assert.deepEqual([...idsPrivados(base())], ['s', 's1', 's2', 's2x']);
  assert.equal(idsPrivados(base().map((e) => ({ ...e, privado: false }))).size, 0);
  assert.equal(esRaizPrivada(base()[2]), true);
  assert.equal(esRaizPrivada(base()[3]), false, 'lo que cuelga no lleva la marca');
});

test('documentoSinPrivados: sin nada privado devuelve el mismo documento', () => {
  const sinMarca = doc({ entregables: base().map((e) => ({ ...e, privado: false })) });
  assert.equal(documentoSinPrivados(sinMarca), sinMarca);
});

test('documentoSinPrivados: quita lo privado y las dependencias que lo apuntaban, sin tocar el original', () => {
  const original = doc();
  const visto = documentoSinPrivados(original);
  assert.deepEqual(visto.entregables.map((e) => e.id), ['a', 'a1', 'b']);
  assert.deepEqual(visto.entregables[1].dependeDe, [], 'a1 deja de esperar a s1');
  assert.deepEqual(original.entregables[1].dependeDe, ['s1']);
  assert.equal(visto.entregables[2], original.entregables[6], 'lo que no cambia es el mismo objeto');
  assert.deepEqual(validar(visto), [], 'lo que queda es un documento válido');
});

test('documentoSinPrivados: lo privado no entra en ninguna cuenta', () => {
  const entero = derivar(doc().entregables);
  assert.equal(entero.resumen.total.confirmados, 9);
  assert.equal(entero.resumen.total.noDefinidas, 1);
  assert.equal(entero.porId.get('a1').bloqueado, true);

  const visto = documentoSinPrivados(doc());
  const derivados = derivar(visto.entregables);
  assert.equal(derivados.resumen.total.confirmados, 6);
  assert.equal(derivados.resumen.total.noDefinidas, 0);
  assert.equal(derivados.porId.get('a1').bloqueado, false, 'lo que esperaba a algo privado se ve sin bloquear');
  assert.deepEqual(cargaPorPersona(visto, derivados).get('ana'), { asignaciones: 1, hojas: 1, dias: 4, sinEstimar: 0 });
  assert.doesNotMatch(exportarMarkdown(visto.entregables), /Secreto|S1|S2/);
});

test('documentoSinPrivados: el repaso compara solo lo que se ve y no enseña el historial', () => {
  const original = doc({
    repasos: [{ fecha: '2026-12-03T17:00', faltan: 12, sinDefinir: 1, hechos: 0, despriorizados: 0, avance: null, reestimacion: null, alcance: null }],
    fotoDeRepaso: { fecha: '2026-12-03T17:00', hojas: { a1: 5, s1: 5, s2x: null, b: 2 } },
  });
  const visto = documentoSinPrivados(original);
  assert.deepEqual(visto.repasos, []);
  assert.deepEqual(visto.fotoDeRepaso, { fecha: '2026-12-03T17:00', hojas: { a1: 5, b: 2 } });
  const linea = lineaDeRepaso(visto, '2026-12-10T17:00', derivar(visto.entregables));
  assert.deepEqual({ faltan: linea.faltan, avance: linea.avance, reestimacion: linea.reestimacion, alcance: linea.alcance }, { faltan: 6, avance: 1, reestimacion: 0, alcance: 0 });
  assert.equal(original.repasos.length, 1, 'el historial guardado no se toca');
});
