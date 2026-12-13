import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actualizar, completar, crear, documentoVacio, duplicar, eliminar, indexar, normalizar, validar } from '../lib/arbol.js';
import { FOCO_INICIAL, agregarFoco, alinearOrdenes, conLista, desmarcar, eliminarFoco, marcar, moverEnElOrden, ordenDelFoco, quitarMarcas, renombrarFoco } from '../lib/focos.js';
import { anotarCambio, deshacer, historialVacio, rehacer } from '../lib/historial.js';
import { documentoSinPrivados } from '../lib/privado.js';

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
  assert.deepEqual(documentoVacio().focos, [{ id: 'foco', nombre: 'Foco', orden: [] }]);
  assert.deepEqual(FOCO_INICIAL, { id: 'foco', nombre: 'Foco' });
  assert.deepEqual(normalizar({ entregables: [] }).focos, [{ id: 'foco', nombre: 'Foco', orden: [] }]);
  assert.deepEqual(normalizar({ focos: [], entregables: [] }).focos, [{ id: 'foco', nombre: 'Foco', orden: [] }], 'vacía tampoco vale: siempre hay uno');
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
  assert.deepEqual(nuevo.focos.at(-1), { id: 'comite', nombre: 'Comité de obra', orden: [] }, 'sin nada marcado');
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

// ---------------------------------------------------------------------------
// Orden de prioridad
// ---------------------------------------------------------------------------

const ordenDe = (doc, foco) => doc.focos.find((f) => f.id === foco).orden;
/** El orden como lo leen las vistas: lo marcado a la vista, del n.º 1 en adelante. */
const numerados = (doc, foco) => ordenDelFoco(doc.focos.find((f) => f.id === foco), indexar(doc.entregables));

const conOrden = () =>
  normalizar({
    focos: [
      { id: 'hoy', nombre: 'Hoy', orden: ['b', 'r', 'c'] },
      { id: 'ana', nombre: 'Pedido de Ana', orden: ['c', 'b'] },
    ],
    entregables: [
      { id: 'r', focos: ['hoy'] },
      { id: 'a', padre: 'r' },
      { id: 'b', padre: 'r', focos: ['hoy', 'ana'] },
      { id: 'c', focos: ['hoy', 'ana'] },
    ],
  });

test('orden: un archivo sin orden guardado abre con el orden del árbol', () => {
  const doc = base();
  assert.deepEqual(ordenDe(doc, 'hoy'), ['r', 'a']);
  assert.deepEqual(ordenDe(doc, 'ana'), ['a']);
  assert.deepEqual(validar(doc), []);
  // Escrito a mano con la lista fuera del orden del árbol: manda el árbol, no la lista.
  const desordenado = normalizar({ entregables: [{ id: 'h', padre: 'p', focos: ['foco'] }, { id: 'q', focos: ['foco'] }, { id: 'p', focos: ['foco'] }] });
  assert.deepEqual(ordenDe(desordenado, 'foco'), ['q', 'p', 'h']);
  // Un archivo de antes de los focos: lo marcado con enFoco, en el orden del árbol.
  assert.deepEqual(ordenDe(normalizar({ entregables: [{ id: 'x', enFoco: true }, { id: 'y' }, { id: 'z', enFoco: true }] }), 'foco'), ['x', 'z']);
});

test('orden: al leer se reconcilia con las marcas, que mandan', () => {
  const leido = normalizar({
    focos: [
      { id: 'hoy', nombre: 'Hoy', orden: ['c', 'nada', 'a', 'c', 'b'] },
      { id: 'otro', nombre: 'Otro', orden: 'no es una lista' },
    ],
    entregables: [
      { id: 'a', focos: ['hoy'] },
      { id: 'b' },
      { id: 'c', focos: ['hoy', 'otro'] },
      { id: 'd', focos: ['hoy'] },
    ],
  });
  assert.deepEqual(ordenDe(leido, 'hoy'), ['c', 'a', 'd'], 'fuera lo que no existe, lo no marcado y lo repetido; lo que faltaba, al final');
  assert.deepEqual(ordenDe(leido, 'otro'), ['c'], 'un orden que no es una lista se rehace');
  assert.deepEqual(validar(leido), []);
  assert.equal(alinearOrdenes(leido), leido, 'ya alineado, el mismo documento');
  assert.deepEqual(ordenDe(conOrden(), 'hoy'), ['b', 'r', 'c'], 'un orden alineado se conserva tal cual');
});

test('orden: cada foco tiene el suyo, y lo recién marcado entra al final', () => {
  const doc = conOrden();
  assert.deepEqual(numerados(doc, 'hoy'), ['b', 'r', 'c']);
  assert.deepEqual(numerados(doc, 'ana'), ['c', 'b'], 'c es el n.º 3 en «Hoy» y el n.º 1 en «Pedido de Ana»');
  const marcado = marcar(doc, 'a', 'hoy');
  assert.deepEqual(ordenDe(marcado, 'hoy'), ['b', 'r', 'c', 'a']);
  assert.deepEqual(ordenDe(marcado, 'ana'), ['c', 'b'], 'los otros focos no cambian');
  assert.deepEqual(ordenDe(marcar(marcado, 'a', 'ana'), 'ana'), ['c', 'b', 'a']);
  assert.equal(marcar(marcado, 'a', 'hoy'), marcado, 'si ya estaba, nada');
  assert.deepEqual(validar(marcado), []);
});

test('orden: al desmarcar o quitar las marcas, la numeración se cierra sola', () => {
  const doc = conOrden();
  const sinR = desmarcar(doc, 'r', 'hoy');
  assert.deepEqual(ordenDe(sinR, 'hoy'), ['b', 'c']);
  assert.deepEqual(ordenDe(sinR, 'ana'), ['c', 'b']);
  assert.deepEqual(ordenDe(desmarcar(doc, 'b', 'ana'), 'ana'), ['c']);
  const sinMarcas = quitarMarcas(doc, 'hoy', ['b', 'c']);
  assert.deepEqual(ordenDe(sinMarcas, 'hoy'), ['r']);
  assert.deepEqual(ordenDe(sinMarcas, 'ana'), ['c', 'b'], 'quitar las de un foco no toca el orden de los otros');
  assert.deepEqual(ordenDe(quitarMarcas(doc, 'hoy', ['b', 'r', 'c']), 'hoy'), []);
  // Desmarcar y volver a marcar lo deja al final.
  assert.deepEqual(ordenDe(marcar(sinR, 'r', 'hoy'), 'hoy'), ['b', 'c', 'r']);
  for (const cambiado of [sinR, sinMarcas]) assert.equal(alinearOrdenes(cambiado), cambiado, 'nada queda desalineado');
});

test('orden: eliminar un foco se lleva su orden; los demás no cambian', () => {
  const doc = conOrden();
  const sinHoy = eliminarFoco(doc, 'hoy');
  assert.deepEqual(sinHoy.focos, [{ id: 'ana', nombre: 'Pedido de Ana', orden: ['c', 'b'] }]);
  assert.equal(alinearOrdenes(sinHoy), sinHoy);
  assert.deepEqual(agregarFoco(doc, { id: 'n', nombre: 'Nuevo' }).focos.at(-1).orden, []);
  assert.deepEqual(documentoVacio().focos[0].orden, []);
});

test('orden: eliminar un entregable (con lo que cuelga) lo saca de todos los órdenes', () => {
  const doc = conOrden();
  const sinC = conLista(doc, eliminar(doc.entregables, 'c'));
  assert.deepEqual(ordenDe(sinC, 'hoy'), ['b', 'r']);
  assert.deepEqual(ordenDe(sinC, 'ana'), ['b']);
  const sinR = conLista(doc, eliminar(doc.entregables, 'r'));
  assert.deepEqual(ordenDe(sinR, 'hoy'), ['c'], 'también lo marcado que colgaba de él');
  assert.deepEqual(ordenDe(sinR, 'ana'), ['c']);
  assert.deepEqual(validar(sinR), []);
  assert.equal(conLista(doc, doc.entregables), doc, 'sin cambio en la lista, el mismo documento');
});

test('orden: duplicar no mete la copia en ningún orden', () => {
  const doc = conOrden();
  const { lista } = duplicar(doc.entregables, 'r', (usados) => `x${usados.length}`);
  const duplicado = conLista(doc, lista);
  assert.deepEqual(duplicado.focos, doc.focos);
  assert.equal(alinearOrdenes(duplicado), duplicado);
});

test('orden: deshacer y rehacer devuelven también el orden', () => {
  const doc = conOrden();
  const subido = moverEnElOrden(doc, 'hoy', 'c', -1);
  const atras = deshacer(anotarCambio(historialVacio(), doc), subido);
  assert.deepEqual(ordenDe(atras.doc, 'hoy'), ['b', 'r', 'c']);
  assert.deepEqual(ordenDe(rehacer(atras.historial, atras.doc).doc, 'hoy'), ['b', 'c', 'r']);
  const desmarcado = desmarcar(doc, 'b', 'hoy');
  const vuelta = deshacer(anotarCambio(historialVacio(), doc), desmarcado).doc;
  assert.deepEqual(ordenDe(vuelta, 'hoy'), ['b', 'r', 'c'], 'lo desmarcado vuelve a su lugar, no al final');
  assert.equal(alinearOrdenes(vuelta), vuelta);
});

test('moverEnElOrden: sube y baja un lugar; solo cambia el orden', () => {
  const doc = conOrden();
  assert.deepEqual(ordenDe(moverEnElOrden(doc, 'hoy', 'r', -1), 'hoy'), ['r', 'b', 'c']);
  assert.deepEqual(ordenDe(moverEnElOrden(doc, 'hoy', 'r', 1), 'hoy'), ['b', 'c', 'r']);
  assert.equal(moverEnElOrden(doc, 'hoy', 'b', -1), doc, 'el primero no sube');
  assert.equal(moverEnElOrden(doc, 'hoy', 'c', 1), doc, 'el último no baja');
  const movido = moverEnElOrden(doc, 'hoy', 'c', -1);
  assert.equal(movido.entregables, doc.entregables, 'ni las marcas ni el árbol cambian');
  assert.deepEqual(ordenDe(movido, 'ana'), ['c', 'b'], 'ni el orden de los otros focos');
  assert.throws(() => moverEnElOrden(doc, 'hoy', 'a', 1), /No está marcado/);
  assert.throws(() => moverEnElOrden(doc, 'nada', 'a', 1), /No existe el foco/);
});

test('orden: con lo privado oculto, los números van sin huecos y se mueve entre lo que se ve', () => {
  const doc = normalizar({
    focos: [{ id: 'foco', nombre: 'Foco', orden: ['a', 'p', 'b'] }],
    entregables: [
      { id: 'a', focos: ['foco'] },
      { id: 'p', privado: true, focos: ['foco'] },
      { id: 'b', focos: ['foco'] },
    ],
  });
  const aLaVista = documentoSinPrivados(doc);
  assert.deepEqual(ordenDelFoco(aLaVista.focos[0], indexar(aLaVista.entregables)), ['a', 'b'], 'b es el n.º 2');
  const ocultos = new Set(['p']);
  assert.deepEqual(ordenDe(moverEnElOrden(doc, 'foco', 'b', -1, ocultos), 'foco'), ['b', 'a', 'p'], 'pasa de largo a lo oculto');
  assert.deepEqual(ordenDe(moverEnElOrden(doc, 'foco', 'a', 1, ocultos), 'foco'), ['p', 'b', 'a']);
  assert.equal(moverEnElOrden(doc, 'foco', 'b', 1, ocultos), doc);
});

test('ordenDelFoco: si el orden no cuadra con las marcas, mandan las marcas', () => {
  const doc = conOrden();
  const foco = { id: 'hoy', orden: ['c', 'a', 'c'] };
  assert.deepEqual(ordenDelFoco(foco, indexar(doc.entregables)), ['c', 'r', 'b'], 'lo no marcado y lo repetido no cuentan; lo que falta va en el orden del árbol');
  assert.deepEqual(ordenDelFoco({ id: 'hoy' }, indexar(doc.entregables)), ['r', 'b', 'c']);
});
