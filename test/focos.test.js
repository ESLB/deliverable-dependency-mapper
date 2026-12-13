import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actualizar, completar, crear, documentoVacio, duplicar, normalizar, validar } from '../lib/arbol.js';
import { FOCO_INICIAL, agregarFoco, desmarcar, eliminarFoco, marcar, quitarMarcas, renombrarFoco } from '../lib/focos.js';

const base = () =>
  normalizar({
    focos: [
      { id: 'hoy', nombre: 'Hoy' },
      { id: 'ana', nombre: 'Pedido de Ana' },
    ],
    entregables: [
      { id: 'r', focos: ['hoy'] },
      { id: 'a', padre: 'r', dias: 2, focos: ['hoy', 'ana'] },
      { id: 'b', padre: 'r', dias: 3 },
    ],
  });

const focosDe = (doc, id) => doc.entregables.find((e) => e.id === id).focos;

test('un documento nuevo, o uno sin focos, trae el foco inicial', () => {
  assert.deepEqual(documentoVacio().focos, [{ id: 'foco', nombre: 'Foco' }]);
  assert.deepEqual(FOCO_INICIAL, { id: 'foco', nombre: 'Foco' });
  assert.deepEqual(normalizar({ entregables: [] }).focos, [{ id: 'foco', nombre: 'Foco' }]);
  assert.deepEqual(normalizar({ focos: [], entregables: [] }).focos, [{ id: 'foco', nombre: 'Foco' }], 'vacía tampoco vale: siempre hay uno');
  const leido = normalizar({ entregables: [{ id: 'a' }] });
  assert.deepEqual(leido.entregables[0].focos, [], 'sin marcas en el archivo, en ningún foco');
  assert.deepEqual(validar(leido), []);
  assert.deepEqual(validar({ ...leido, focos: undefined }), [], 'sin la lista vale como la del foco inicial');
});

test('un archivo de antes de los focos: lo marcado con enFoco pasa al primer foco', () => {
  const antiguo = normalizar({
    entregables: [
      { id: 'a', enFoco: true },
      { id: 'b', enFoco: false },
      { id: 'c' },
    ],
  });
  assert.deepEqual(validar(antiguo), []);
  assert.deepEqual(antiguo.entregables.map((e) => e.focos), [['foco'], [], []]);
  assert.ok(antiguo.entregables.every((e) => !('enFoco' in e)), 'el campo desaparece');
  const conFocos = normalizar({ focos: [{ id: 'hoy', nombre: 'Hoy' }, { id: 'x', nombre: 'X' }], entregables: [{ id: 'a', enFoco: true, focos: ['x'] }] });
  assert.deepEqual(conFocos.entregables[0].focos, ['x', 'hoy'], 'al primero de la lista, sin repetir');
});

test('validar: los focos del documento y los de cada entregable', () => {
  const doc = base();
  assert.deepEqual(validar(doc), []);
  assert.match(validar({ ...doc, focos: [] })[0], /al menos un foco/);
  assert.match(validar({ ...doc, focos: [{ id: 'hoy', nombre: '' }, { id: 'ana', nombre: 'Ana' }] })[0], /«nombre» debe ser un texto no vacío/);
  assert.match(validar({ ...doc, focos: [...doc.focos, { id: 'hoy', nombre: 'Otro' }] })[0], /el id está repetido/);
  const con = (focos) => validar({ ...doc, entregables: doc.entregables.map((e) => (e.id === 'b' ? { ...e, focos } : e)) });
  assert.match(con(['nada'])[0], /está en el foco «nada», que no existe/);
  assert.match(con(['hoy', 'hoy'])[0], /«focos» tiene ids repetidos/);
  assert.match(con('hoy')[0], /«focos» debe ser una lista de ids de focos/);
});

test('agregarFoco: al final, con el nombre limpio; vacío o repetido se rechaza', () => {
  const doc = base();
  const nuevo = agregarFoco(doc, { id: 'comite', nombre: '  Comité   de obra ' });
  assert.deepEqual(nuevo.focos.at(-1), { id: 'comite', nombre: 'Comité de obra' });
  assert.equal(doc.focos.length, 2, 'el original no cambia');
  assert.throws(() => agregarFoco(doc, { id: 'x', nombre: '   ' }), /necesita un nombre/);
  assert.throws(() => agregarFoco(doc, { id: 'x', nombre: 'HOY' }), /Ya hay un foco llamado «HOY»/);
  assert.throws(() => agregarFoco(doc, { id: 'x', nombre: 'pedido de ána' }), /Ya hay un foco/, 'sin fijarse en tildes');
  assert.throws(() => agregarFoco(doc, { id: 'hoy', nombre: 'Otro' }), /Ya existe un foco con el id/);
});

test('renombrarFoco: cambia el nombre y lo marcado sigue en él', () => {
  const doc = base();
  const nuevo = renombrarFoco(doc, 'hoy', 'Mañana');
  assert.equal(nuevo.focos[0].nombre, 'Mañana');
  assert.deepEqual(focosDe(nuevo, 'a'), ['hoy', 'ana']);
  assert.equal(renombrarFoco(doc, 'hoy', ' Hoy '), doc, 'el mismo nombre no cambia nada');
  assert.equal(renombrarFoco(doc, 'hoy', 'hoy').focos[0].nombre, 'hoy', 'sí puede cambiar solo mayúsculas');
  assert.throws(() => renombrarFoco(doc, 'hoy', ''), /necesita un nombre/);
  assert.throws(() => renombrarFoco(doc, 'hoy', 'Pedido de Ana'), /Ya hay un foco llamado/);
  assert.throws(() => renombrarFoco(doc, 'nada', 'X'), /No existe el foco/);
});

test('eliminarFoco: lo quita de todos los entregables; el único no se elimina', () => {
  const doc = base();
  const sinHoy = eliminarFoco(doc, 'hoy');
  assert.deepEqual(sinHoy.focos.map((f) => f.id), ['ana']);
  assert.deepEqual(sinHoy.entregables.map((e) => e.focos), [[], ['ana'], []]);
  assert.deepEqual(validar(sinHoy), []);
  assert.equal(sinHoy.entregables[2], doc.entregables[2], 'lo que no cambia es el mismo objeto');
  assert.throws(() => eliminarFoco(sinHoy, 'ana'), /No se puede eliminar el único foco/);
  assert.throws(() => eliminarFoco(doc, 'nada'), /No existe el foco/);
});

test('marcar y desmarcar: un entregable puede estar en varios focos', () => {
  const doc = base();
  const marcado = marcar(doc, 'b', 'ana');
  assert.deepEqual(focosDe(marcado, 'b'), ['ana']);
  assert.deepEqual(focosDe(marcar(marcado, 'b', 'hoy'), 'b'), ['ana', 'hoy']);
  assert.equal(marcar(doc, 'a', 'hoy'), doc, 'si ya estaba, nada');
  assert.deepEqual(focosDe(desmarcar(doc, 'a', 'hoy'), 'a'), ['ana'], 'sacarlo de uno no lo saca de los otros');
  assert.equal(desmarcar(doc, 'b', 'hoy'), doc, 'si no estaba, nada');
  assert.throws(() => marcar(doc, 'b', 'nada'), /No existe el foco/);
  assert.throws(() => marcar(doc, 'nada', 'hoy'), /No existe el entregable/);
});

test('quitarMarcas: de un foco, solo lo pedido y de una vez; los demás focos no cambian', () => {
  const doc = base();
  const sinHoy = quitarMarcas(doc, 'hoy', ['r', 'a', 'b']);
  assert.deepEqual(sinHoy.entregables.map((e) => e.focos), [[], ['ana'], []]);
  assert.deepEqual(quitarMarcas(doc, 'hoy', ['a']).entregables.map((e) => e.focos), [['hoy'], ['ana'], []], 'solo los pedidos (lo privado oculto no se pasa)');
  assert.equal(quitarMarcas(sinHoy, 'hoy', ['r', 'a']), sinHoy, 'sin nada que quitar, el mismo documento');
  assert.throws(() => quitarMarcas(doc, 'nada', ['a']), /No existe el foco/);
});

test('los focos no se cambian con actualizar ni al crear, y una copia no nace en ninguno', () => {
  const doc = base();
  assert.throws(() => actualizar(doc.entregables, 'a', { focos: [] }), /no se cambian con «actualizar»/);
  assert.throws(() => crear(doc.entregables, { id: 'n', focos: ['hoy'] }), /se marcan después de crear/);
  const { lista, ids } = duplicar(doc.entregables, 'r', (usados) => `x${usados.length}`);
  const porId = new Map(lista.map((e) => [e.id, e]));
  assert.deepEqual(porId.get(ids.get('r')).focos, []);
  assert.deepEqual(porId.get(ids.get('a')).focos, []);
  assert.deepEqual(porId.get('a').focos, ['hoy', 'ana']);
  assert.deepEqual(completar({ id: 'z' }).focos, []);
});
