import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completar } from '../lib/arbol.js';
import { anotarCambio, cerrarGrupo, deshacer, historialVacio, primeroQueReaparece, rehacer } from '../lib/historial.js';

const doc = (nombre, revision = 0) => ({ version: 1, revision, nombre });

test('deshacer y rehacer: vuelven al documento de antes y al de después', () => {
  const [a, b, c] = [doc('a'), doc('b'), doc('c')];
  let historial = anotarCambio(historialVacio(), a);
  historial = anotarCambio(historial, b);

  const atras = deshacer(historial, c);
  assert.equal(atras.doc.nombre, 'b');
  const masAtras = deshacer(atras.historial, atras.doc);
  assert.equal(masAtras.doc.nombre, 'a');
  assert.equal(deshacer(masAtras.historial, masAtras.doc), null, 'no queda nada que deshacer');

  const adelante = rehacer(masAtras.historial, masAtras.doc);
  assert.equal(adelante.doc.nombre, 'b');
  assert.equal(rehacer(adelante.historial, adelante.doc).doc.nombre, 'c');
  assert.equal(rehacer(historialVacio(), a), null, 'no hay nada que rehacer');
});

test('deshacer y rehacer: conservan la revisión del documento actual', () => {
  const historial = anotarCambio(historialVacio(), doc('a', 3));
  const atras = deshacer(historial, doc('b', 7));
  assert.deepEqual(atras.doc, doc('a', 7));
  assert.deepEqual(rehacer(atras.historial, { ...atras.doc, revision: 9 }).doc, doc('b', 9));
});

test('anotarCambio: un cambio nuevo descarta lo que se podía rehacer', () => {
  let historial = anotarCambio(historialVacio(), doc('a'));
  historial = deshacer(historial, doc('b')).historial;
  assert.equal(historial.adelante.length, 1);
  historial = anotarCambio(historial, doc('a'));
  assert.equal(historial.adelante.length, 0);
});

test('anotarCambio: los cambios seguidos del mismo grupo son un solo paso', () => {
  const vacio = doc('');
  let historial = anotarCambio(historialVacio(), vacio, 'nombre:x');
  historial = anotarCambio(historial, doc('H'), 'nombre:x');
  historial = anotarCambio(historial, doc('Ho'), 'nombre:x');
  assert.equal(historial.atras.length, 1);
  assert.equal(deshacer(historial, doc('Hol')).doc.nombre, '', 'vuelve a antes del primero');

  // Otro grupo, un cambio sin grupo o cerrar el grupo empiezan un paso nuevo.
  assert.equal(anotarCambio(historial, doc('Hol'), 'nombre:y').atras.length, 2);
  assert.equal(anotarCambio(historial, doc('Hol')).atras.length, 2);
  assert.equal(anotarCambio(cerrarGrupo(historial), doc('Hol'), 'nombre:x').atras.length, 2);
  // Tras deshacer, el grupo también se cierra.
  const atras = deshacer(historial, doc('Hol'));
  assert.equal(anotarCambio(atras.historial, atras.doc, 'nombre:x').atras.length, 1);
});

test('anotarCambio: recuerda como mucho el tope de pasos, los más recientes', () => {
  let historial = historialVacio();
  for (let i = 0; i < 5; i += 1) historial = anotarCambio(historial, doc(String(i)), null, 3);
  assert.deepEqual(historial.atras.map((d) => d.nombre), ['2', '3', '4']);
});

test('anotarCambio y cerrarGrupo: no tocan el historial que reciben', () => {
  const original = historialVacio();
  const despues = anotarCambio(original, doc('a'), 'g');
  assert.deepEqual(original, historialVacio());
  assert.equal(cerrarGrupo(despues).grupo, null);
  assert.equal(despues.grupo, 'g');
});

test('primeroQueReaparece: el de más arriba de lo que vuelve, o null', () => {
  const lista = [
    { id: 'a' },
    { id: 'a1', padre: 'a' },
    { id: 'a1x', padre: 'a1' },
    { id: 'b' },
  ].map(completar);
  assert.equal(primeroQueReaparece(lista.filter((e) => e.id !== 'a1' && e.id !== 'a1x'), lista), 'a1');
  assert.equal(primeroQueReaparece(lista.filter((e) => e.id !== 'b'), lista), 'b');
  assert.equal(primeroQueReaparece(lista, lista.slice(0, 2)), null, 'si solo se va algo, no vuelve nada');
});
