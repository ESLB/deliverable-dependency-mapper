import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completar } from '../lib/arbol.js';
import { exportarMarkdown } from '../lib/markdown.js';
import { documentoSinPrivados } from '../lib/privado.js';
import { raicesConBarraEncima } from '../lib/separadores.js';

// Raíces a, b, c, d, e, en ese orden; a1 cuelga de a.
const raices = (marcadas = [], privadas = []) =>
  [
    { id: 'a', nombre: 'A' },
    { id: 'a1', padre: 'a', nombre: 'A1' },
    { id: 'b', nombre: 'B' },
    { id: 'c', nombre: 'C' },
    { id: 'd', nombre: 'D' },
    { id: 'e', nombre: 'E' },
  ].map((e) => completar({ ...e, separador: marcadas.includes(e.id), privado: privadas.includes(e.id) }));

const conBarra = (lista, aLaVista = lista.map((e) => e.id)) => [...raicesConBarraEncima(lista, aLaVista)].sort();

test('raicesConBarraEncima: la barra va encima de la raíz que sigue a la marcada', () => {
  assert.deepEqual(conBarra(raices()), [], 'sin marcas, ninguna barra');
  assert.deepEqual(conBarra(raices(['b'])), ['c']);
  assert.deepEqual(conBarra(raices(['a', 'c'])), ['b', 'd']);
  assert.deepEqual(conBarra(raices(['e'])), [], 'tras la última raíz no se dibuja nada');
});

test('raicesConBarraEncima: lo que no es raíz no cuenta', () => {
  // Una marca en un hijo no es válida, pero si llegara no debe partir nada.
  const lista = raices().map((e) => (e.id === 'a1' ? { ...e, separador: true } : e));
  assert.deepEqual(conBarra(lista), []);
  assert.deepEqual(conBarra(raices(['a']), ['a1', 'b']), [], 'un hijo a la vista no es la raíz a la vista anterior');
});

test('raicesConBarraEncima: si la raíz marcada no se ve, la barra va encima de la siguiente que se ve', () => {
  // b está marcada y no se ve: la barra pasa a c.
  assert.deepEqual(conBarra(raices(['b']), ['a', 'c', 'd']), ['c']);
  // b marcada y ni b ni c se ven: la barra va encima de d.
  assert.deepEqual(conBarra(raices(['b']), ['a', 'd', 'e']), ['d']);
  // Dos marcas seguidas entre dos que se ven dan una sola barra.
  assert.deepEqual(conBarra(raices(['b', 'c']), ['a', 'd']), ['d']);
});

test('raicesConBarraEncima: la primera raíz a la vista nunca lleva barra', () => {
  // a está marcada y no se ve; b es la primera que se ve.
  assert.deepEqual(conBarra(raices(['a']), ['b', 'c']), []);
  assert.deepEqual(conBarra(raices(['a', 'c']), ['b', 'd']), ['d']);
  assert.deepEqual(conBarra(raices(['a']), []), [], 'sin nada a la vista, nada');
});

test('raicesConBarraEncima: con «Ocultar privadas» mira el documento completo y solo nombra lo que se ve', () => {
  const lista = raices(['b'], ['b']);
  const aLaVista = documentoSinPrivados({ entregables: lista }).entregables.map((e) => e.id);
  assert.deepEqual(aLaVista, ['a', 'a1', 'c', 'd', 'e']);
  assert.deepEqual(conBarra(lista, aLaVista), ['c'], 'el separador de la raíz privada sigue agrupando');
  assert.deepEqual(conBarra(aLaVista.map((id) => lista.find((e) => e.id === id))), [], 'con solo lo que se ve, la marca se perdería');
});

test('markdown: una regla horizontal entre grupos de raíces', () => {
  const md = exportarMarkdown(raices(['a']));
  assert.ok(md.includes('  - [ ] A1 — sin estimar\n\n---\n\n- [ ] B — sin estimar'), 'la regla va tras lo que cuelga de la raíz marcada, entre líneas en blanco');
  assert.equal(md.split('\n---\n').length, 2, 'una sola regla');
  assert.ok(!exportarMarkdown(raices(['e'])).includes('\n---\n'), 'tras la última raíz no va nada');
});

test('markdown: el separador de una raíz oculta sigue separando, sin decir nada de ella', () => {
  const lista = raices(['b'], ['b']);
  const sinPrivados = documentoSinPrivados({ entregables: lista }).entregables;
  const md = exportarMarkdown(sinPrivados, { todos: lista });
  assert.ok(md.includes('- [ ] A'));
  assert.ok(md.includes('\n\n---\n\n- [ ] C'));
  assert.ok(!md.includes('B'), 'lo privado no sale');
});
