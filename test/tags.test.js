import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actualizar, completar, crear, normalizar, validar } from '../lib/arbol.js';
import { exportarMarkdown } from '../lib/markdown.js';
import { documentoSinPrivados } from '../lib/privado.js';
import { derivar } from '../lib/sumas.js';
import { COLORES_SUGERIDOS, PALETA, agregarTag, cambiarTag, colorSugerido, eliminarTag, esColor, ordenarTags, ponerTag, usoDeTags } from '../lib/tags.js';

const base = () =>
  normalizar({
    tags: [
      { id: 'dis', nombre: 'Diseño', color: '#3b82f6' },
      { id: 'cli', nombre: 'Cliente', color: '#e5484d' },
    ],
    entregables: [
      { id: 'r', nombre: 'Raíz', tag: 'dis' },
      { id: 'a', nombre: 'A', padre: 'r', dias: 2, tag: 'cli' },
      { id: 'b', nombre: 'B', padre: 'r', dias: 3 },
      { id: 'c', nombre: 'C', padre: 'r', dias: 1, tag: 'dis' },
    ],
  });

const tagDe = (doc, id) => doc.entregables.find((e) => e.id === id).tag;

test('agregarTag: lo agrega al final con el nombre limpio y el color en minúsculas, sin tocar el documento original', () => {
  const doc = base();
  const nuevo = agregarTag(doc, { id: 'urg', nombre: '  Para   ya ', color: '#22A559' });
  assert.deepEqual(nuevo.tags.at(-1), { id: 'urg', nombre: 'Para ya', color: '#22a559' });
  assert.equal(doc.tags.length, 2);
  assert.deepEqual(validar(nuevo), []);
});

test('agregarTag: rechaza el nombre vacío, el repetido, el color que no lo es y el id repetido', () => {
  const doc = base();
  const color = '#000000';
  assert.throws(() => agregarTag(doc, { id: 'x', nombre: '   ', color }), /necesita un nombre/);
  assert.throws(() => agregarTag(doc, { id: 'x', nombre: 'DISEÑO', color }), /Ya hay un tag llamado «DISEÑO»/);
  assert.throws(() => agregarTag(doc, { id: 'x', nombre: 'Diseno', color }), /Ya hay un tag/, 'sin fijarse en tildes');
  assert.throws(() => agregarTag(doc, { id: 'x', nombre: 'Otro', color: 'rojo' }), /El color del tag/);
  assert.throws(() => agregarTag(doc, { id: 'x', nombre: 'Otro', color: '#fff' }), /El color del tag/);
  assert.throws(() => agregarTag(doc, { id: 'dis', nombre: 'Otro', color }), /Ya existe un tag con el id/);
  assert.equal(agregarTag(doc, { id: 'x', nombre: 'Otro', color: '#3b82f6' }).tags.length, 3, 'dos tags pueden compartir color');
});

test('cambiarTag: el nombre y el color cambian una vez y los entregables lo siguen llevando', () => {
  const doc = base();
  const nuevo = cambiarTag(doc, 'dis', { nombre: 'Diseño gráfico', color: '#8B5CF6' });
  assert.deepEqual(nuevo.tags[0], { id: 'dis', nombre: 'Diseño gráfico', color: '#8b5cf6' });
  assert.equal(nuevo.entregables, doc.entregables, 'los entregables no cambian: lo nombran por su id');
  assert.deepEqual(cambiarTag(doc, 'dis', { color: '#000000' }).tags[0], { id: 'dis', nombre: 'Diseño', color: '#000000' }, 'se puede cambiar solo el color');
  assert.deepEqual(cambiarTag(doc, 'dis', { nombre: 'Arte' }).tags[0], { id: 'dis', nombre: 'Arte', color: '#3b82f6' }, 'o solo el nombre');
});

test('cambiarTag: admite corregir su propio nombre y rechaza lo que no vale', () => {
  const doc = base();
  assert.equal(cambiarTag(doc, 'dis', { nombre: 'diseño' }).tags[0].nombre, 'diseño', 'cambiar solo las mayúsculas no choca consigo mismo');
  assert.equal(cambiarTag(doc, 'dis', { nombre: ' Diseño ', color: '#3B82F6' }), doc, 'lo mismo que ya tenía no cambia nada');
  assert.throws(() => cambiarTag(doc, 'dis', { nombre: 'cliente' }), /Ya hay un tag llamado «cliente»/);
  assert.throws(() => cambiarTag(doc, 'dis', { nombre: '' }), /necesita un nombre/);
  assert.throws(() => cambiarTag(doc, 'dis', { color: 'azul' }), /El color del tag/);
  assert.throws(() => cambiarTag(doc, 'nada', { nombre: 'X' }), /No existe el tag/);
});

test('eliminarTag: lo quita de la lista y deja sin tag a los que lo llevaban', () => {
  const nuevo = eliminarTag(base(), 'dis');
  assert.deepEqual(nuevo.tags.map((tag) => tag.id), ['cli']);
  assert.equal(tagDe(nuevo, 'r'), null);
  assert.equal(tagDe(nuevo, 'c'), null);
  assert.equal(tagDe(nuevo, 'a'), 'cli');
  assert.deepEqual(validar(nuevo), []);
  assert.throws(() => eliminarTag(base(), 'nada'), /No existe el tag/);
});

test('ponerTag: en hojas y ramas, uno a la vez, y sin pasarlo a lo que cuelga', () => {
  const doc = base();
  const cambiado = ponerTag(doc, 'r', 'cli');
  assert.equal(tagDe(cambiado, 'r'), 'cli', 'reemplaza al que tenía');
  assert.equal(tagDe(cambiado, 'b'), null, 'el hijo sin tag sigue sin tag');
  assert.equal(tagDe(cambiado, 'c'), 'dis', 'y el que tenía otro lo conserva');
  assert.equal(tagDe(ponerTag(doc, 'a', null), 'a'), null, 'null se lo quita');
  assert.equal(ponerTag(doc, 'a', 'cli'), doc, 'poner el que ya tiene no cambia nada');
  assert.deepEqual(validar(cambiado), []);
  assert.throws(() => ponerTag(doc, 'b', 'nada'), /No existe el tag/);
  assert.throws(() => ponerTag(doc, 'zzz', 'dis'), /No existe el entregable/);
});

test('el tag no se cambia con crear ni con actualizar', () => {
  const lista = base().entregables;
  assert.throws(() => crear(lista, { id: 'n', tag: 'dis' }), /se pone después/);
  assert.throws(() => actualizar(lista, 'a', { tag: null }), /no se cambia con «actualizar»/);
});

test('validar: tags mal formados y entregables con un tag que no existe', () => {
  const con = (tags, tagDeA = null) => normalizar({ tags, entregables: [{ id: 'a', tag: tagDeA }] });
  const bueno = { id: 'dis', nombre: 'Diseño', color: '#3b82f6' };
  assert.deepEqual(validar(con([bueno], 'dis')), []);
  assert.match(validar(con([bueno], 'otro'))[0], /lleva el tag «otro», que no existe/);
  assert.match(validar(con([bueno], 7))[0], /«tag» debe ser el id de un tag o null/);
  assert.match(validar(con([{ ...bueno, nombre: ' ' }]))[0], /«nombre» debe ser un texto no vacío/);
  assert.match(validar(con([{ ...bueno, color: 'azul' }]))[0], /«color» debe ser un color/);
  assert.match(validar(con([{ id: 'dis', nombre: 'Sin color' }]))[0], /«color» debe ser un color/);
  assert.match(validar(con([bueno, { ...bueno, nombre: 'Otro' }]))[0], /el id está repetido/);
  assert.match(validar(con([{ nombre: 'Sin id', color: '#000000' }]))[0], /«id» debe ser un texto no vacío/);
  assert.match(validar(con('dis'))[0], /«tags» debe ser una lista/);
  assert.deepEqual(validar({ version: 1, revision: 0, entregables: [completar({ id: 'a' })] }), [], 'un documento de antes, sin lista de tags, sigue siendo válido');
});

test('usoDeTags: cuenta los entregables que llevan cada tag, también los que nadie lleva', () => {
  const doc = agregarTag(base(), { id: 'libre', nombre: 'Libre', color: '#000000' });
  assert.deepEqual([...usoDeTags(doc)], [['dis', 2], ['cli', 1], ['libre', 0]]);
});

test('ordenarTags: alfabético sin fijarse en mayúsculas ni tildes, sin tocar la lista', () => {
  const tags = [{ id: '1', nombre: 'web' }, { id: '2', nombre: 'Ámbar' }, { id: '3', nombre: 'Arte' }];
  assert.deepEqual(ordenarTags(tags).map((tag) => tag.nombre), ['Ámbar', 'Arte', 'web']);
  assert.equal(tags[0].nombre, 'web');
});

test('esColor y colorSugerido: propone el primero que nadie usa y, usados todos, repite', () => {
  assert.equal(esColor('#3B82f6'), true);
  for (const malo of ['3b82f6', '#3b82f', '#3b82f6ff', 'red', null, 7]) assert.equal(esColor(malo), false);
  assert.ok(COLORES_SUGERIDOS.every(esColor));
  assert.equal(new Set(COLORES_SUGERIDOS).size, COLORES_SUGERIDOS.length);
  assert.ok(COLORES_SUGERIDOS.every((color) => color === color.toLowerCase()), 'en minúsculas, como se guardan');
  assert.equal(new Set(PALETA.map((opcion) => opcion.nombre)).size, PALETA.length, 'cada color de la paleta tiene su nombre');

  assert.equal(colorSugerido([]), COLORES_SUGERIDOS[0]);
  assert.equal(colorSugerido([{ color: COLORES_SUGERIDOS[0].toUpperCase() }, { color: COLORES_SUGERIDOS[2] }]), COLORES_SUGERIDOS[1]);
  const todos = COLORES_SUGERIDOS.map((color) => ({ color }));
  assert.equal(colorSugerido(todos), COLORES_SUGERIDOS[0]);
  assert.equal(colorSugerido([...todos, { color: '#123456' }]), COLORES_SUGERIDOS[1]);
});

test('el tag no entra en ninguna cuenta, se exporta con su nombre y sigue a la vista con lo privado oculto', () => {
  const doc = base();
  const sinTags = { ...doc, entregables: doc.entregables.map((e) => ({ ...e, tag: null })) };
  assert.deepEqual(derivar(doc.entregables).resumen, derivar(sinTags.entregables).resumen);

  const md = exportarMarkdown(doc.entregables, { tags: doc.tags });
  assert.ok(md.includes('  - [ ] A — 2 d · tag: Cliente'));
  assert.ok(md.includes('  - [ ] B — 3 d\n'), 'sin tag no dice nada');
  assert.ok(exportarMarkdown(doc.entregables).includes('· tag: cli'), 'sin la lista de tags escribe su id');

  const conPrivada = normalizar({ tags: doc.tags, entregables: [{ id: 'p', privado: true, tag: 'cli' }, { id: 'q', tag: 'dis' }] });
  const aLaVista = documentoSinPrivados(conPrivada);
  assert.equal(aLaVista.tags, conPrivada.tags);
  assert.deepEqual([...usoDeTags(aLaVista)], [['dis', 1], ['cli', 0]], 'el uso que se ve no cuenta lo oculto');
});
