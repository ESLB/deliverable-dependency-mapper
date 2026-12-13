import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { actualizar, completar, crear, normalizar, validar } from '../lib/arbol.js';
import { agregarDiaLibre, agregarPersona, asignar, cargaPorPersona, desasignar, eliminarPersona, ordenarPersonas, quitarDiaLibre, renombrarPersona } from '../lib/personas.js';
import { derivar } from '../lib/sumas.js';

const ejemplo = async () => {
  const texto = await readFile(new URL('../ejemplo/entregables.ejemplo.json', import.meta.url), 'utf8');
  return normalizar(JSON.parse(texto));
};

const base = () =>
  normalizar({
    personas: [
      { id: 'ana', nombre: 'Ana' },
      { id: 'luis', nombre: 'Luis' },
    ],
    entregables: [
      { id: 'r', asignados: ['ana'] },
      { id: 'a', padre: 'r', dias: 2, asignados: ['ana', 'luis'] },
      { id: 'b', padre: 'r', dias: 3 },
    ],
  });

const asignados = (doc, id) => doc.entregables.find((e) => e.id === id).asignados;

test('agregarPersona: la agrega al final con el nombre limpio y no toca el documento original', () => {
  const doc = base();
  const nuevo = agregarPersona(doc, { id: 'marta', nombre: '  Marta   Ríos ' });
  assert.deepEqual(nuevo.personas.at(-1), { id: 'marta', nombre: 'Marta Ríos', libres: [] });
  assert.equal(doc.personas.length, 2);
  assert.deepEqual(validar(nuevo), []);
});

test('agregarPersona: rechaza el nombre vacío, el repetido y el id repetido', () => {
  const doc = base();
  assert.throws(() => agregarPersona(doc, { id: 'x', nombre: '   ' }), /necesita un nombre/);
  assert.throws(() => agregarPersona(doc, { id: 'x', nombre: 'ANA' }), /Ya hay una persona llamada «ANA»/);
  assert.throws(() => agregarPersona(doc, { id: 'x', nombre: 'Luís' }), /Ya hay una persona/, 'sin fijarse en tildes');
  assert.throws(() => agregarPersona(doc, { id: 'ana', nombre: 'Otra' }), /Ya existe una persona con el id/);
});

test('renombrarPersona: cambia el nombre una vez y las asignaciones siguen apuntando a ella', () => {
  const doc = base();
  const nuevo = renombrarPersona(doc, 'ana', 'Ana María');
  assert.equal(nuevo.personas.find((p) => p.id === 'ana').nombre, 'Ana María');
  assert.equal(nuevo.entregables, doc.entregables, 'los entregables no cambian: la nombran por su id');
  assert.deepEqual(asignados(nuevo, 'a'), ['ana', 'luis']);
});

test('renombrarPersona: admite corregir su propio nombre y rechaza chocar con otra', () => {
  const doc = base();
  assert.equal(renombrarPersona(doc, 'ana', 'ana').personas[0].nombre, 'ana', 'cambiar solo las mayúsculas no choca consigo misma');
  assert.equal(renombrarPersona(doc, 'ana', ' Ana '), doc, 'el mismo nombre no cambia nada');
  assert.throws(() => renombrarPersona(doc, 'ana', 'luis'), /Ya hay una persona llamada «luis»/);
  assert.throws(() => renombrarPersona(doc, 'ana', ''), /necesita un nombre/);
  assert.throws(() => renombrarPersona(doc, 'nadie', 'X'), /No existe la persona/);
});

test('eliminarPersona: la quita de la lista y de todos los entregables', () => {
  const nuevo = eliminarPersona(base(), 'ana');
  assert.deepEqual(nuevo.personas, [{ id: 'luis', nombre: 'Luis', libres: [] }]);
  assert.deepEqual(asignados(nuevo, 'r'), []);
  assert.deepEqual(asignados(nuevo, 'a'), ['luis']);
  assert.deepEqual(validar(nuevo), []);
  assert.throws(() => eliminarPersona(base(), 'nadie'), /No existe la persona/);
});

test('asignar y desasignar: en hojas y ramas, sin repetir', () => {
  const doc = base();
  const conLuis = asignar(doc, 'b', 'luis');
  assert.deepEqual(asignados(conLuis, 'b'), ['luis']);
  assert.equal(asignar(conLuis, 'b', 'luis'), conLuis, 'asignar dos veces no cambia nada');
  assert.deepEqual(asignados(asignar(doc, 'r', 'luis'), 'r'), ['ana', 'luis']);
  assert.throws(() => asignar(doc, 'b', 'nadie'), /No existe la persona/);
  assert.throws(() => asignar(doc, 'zzz', 'ana'), /No existe el entregable/);

  assert.deepEqual(asignados(desasignar(doc, 'a', 'ana'), 'a'), ['luis']);
  assert.equal(desasignar(doc, 'b', 'ana'), doc, 'quitar a quien no estaba no cambia nada');
});

test('las personas no se cambian con crear ni con actualizar', () => {
  const lista = base().entregables;
  assert.throws(() => crear(lista, { id: 'n', asignados: ['ana'] }), /se asignan después/);
  assert.throws(() => actualizar(lista, 'a', { asignados: [] }), /no se cambian con «actualizar»/);
});

test('validar: personas mal formadas y asignaciones a quien no existe', () => {
  const con = (personas, asignadosDeA = []) => normalizar({ personas, entregables: [{ id: 'a', asignados: asignadosDeA }] });
  assert.deepEqual(validar(con([{ id: 'ana', nombre: 'Ana' }], ['ana'])), []);
  assert.match(validar(con([{ id: 'ana', nombre: 'Ana' }], ['luis']))[0], /asignado a la persona «luis», que no existe/);
  assert.match(validar(con([{ id: 'ana', nombre: ' ' }]))[0], /«nombre» debe ser un texto no vacío/);
  assert.match(validar(con([{ id: 'ana', nombre: 'A' }, { id: 'ana', nombre: 'B' }]))[0], /el id está repetido/);
  assert.match(validar(con([{ nombre: 'Sin id' }]))[0], /«id» debe ser un texto no vacío/);
  assert.match(validar(con('ana'))[0], /«personas» debe ser una lista/);
  assert.match(validar(con([{ id: 'ana', nombre: 'Ana' }], ['ana', 'ana']))[0], /«asignados» tiene ids repetidos/);
  assert.deepEqual(validar({ version: 1, revision: 0, entregables: [completar({ id: 'a' })] }), [], 'un documento de antes, sin lista de personas, sigue siendo válido');
});

test('cargaPorPersona: cuenta asignaciones y el esfuerzo de sus hojas pendientes', async () => {
  const doc = await ejemplo();
  const carga = cargaPorPersona(doc, derivar(doc.entregables));
  assert.deepEqual(carga.get('ana'), { asignaciones: 3, hojas: 3, dias: 5, sinEstimar: 1 });
  assert.deepEqual(carga.get('luis'), { asignaciones: 3, hojas: 2, dias: 2, sinEstimar: 1 }, 'la hoja hecha cuenta como asignación pero no como pendiente');
  assert.deepEqual(carga.get('marta'), { asignaciones: 2, hojas: 1, dias: 6, sinEstimar: 0 }, 'la rama cuenta como asignación pero no suma días');

  const conDespriorizada = normalizar({
    personas: [{ id: 'x', nombre: 'X' }],
    entregables: [{ id: 'a', dias: 1, asignados: ['x'] }, { id: 'b', dias: 7, despriorizado: true, asignados: ['x'] }],
  });
  assert.deepEqual(
    cargaPorPersona(conDespriorizada, derivar(conDespriorizada.entregables)).get('x'),
    { asignaciones: 2, hojas: 1, dias: 1, sinEstimar: 0 },
    'lo despriorizado cuenta como asignación pero no como pendiente',
  );

  const sinNadie = normalizar({ personas: [{ id: 'x', nombre: 'X' }], entregables: [{ id: 'a', dias: 1 }] });
  assert.deepEqual(cargaPorPersona(sinNadie, derivar(sinNadie.entregables)).get('x'), { asignaciones: 0, hojas: 0, dias: 0, sinEstimar: 0 });
});

test('ordenarPersonas: alfabético sin fijarse en mayúsculas ni tildes, sin tocar la lista', () => {
  const personas = [{ id: '1', nombre: 'luis' }, { id: '2', nombre: 'Ángela' }, { id: '3', nombre: 'Ana' }];
  assert.deepEqual(ordenarPersonas(personas).map((p) => p.nombre), ['Ana', 'Ángela', 'luis']);
  assert.equal(personas[0].nombre, 'luis');
});

test('agregarDiaLibre y quitarDiaLibre: en orden, sin repetir y solo de esa persona', () => {
  const doc = base();
  const conUno = agregarDiaLibre(doc, 'ana', { desde: '2027-01-04', hasta: '2027-01-08' });
  const conDos = agregarDiaLibre(conUno, 'ana', { desde: '2026-12-24', parte: 'tarde' });
  assert.deepEqual(conDos.personas[0].libres, [
    { desde: '2026-12-24', hasta: '2026-12-24', parte: 'tarde' },
    { desde: '2027-01-04', hasta: '2027-01-08', parte: 'dia' },
  ]);
  assert.deepEqual(conDos.personas[1].libres, [], 'Luis no cambia');
  assert.deepEqual(doc.personas[0].libres, [], 'no toca el documento original');
  assert.deepEqual(validar(conDos), []);
  assert.throws(() => agregarDiaLibre(conDos, 'ana', { desde: '2026-12-24', parte: 'tarde' }), /Ya está anotado ese día libre de «Ana»/);
  assert.throws(() => agregarDiaLibre(doc, 'ana', { desde: '2027-01-08', hasta: '2027-01-04' }), /«hasta» no puede ser anterior/);
  assert.throws(() => agregarDiaLibre(doc, 'nadie', { desde: '2027-01-08' }), /No existe la persona/);

  assert.deepEqual(quitarDiaLibre(conDos, 'ana', { desde: '2027-01-04', hasta: '2027-01-08', parte: 'dia' }).personas[0].libres, [{ desde: '2026-12-24', hasta: '2026-12-24', parte: 'tarde' }]);
  assert.equal(quitarDiaLibre(conDos, 'luis', { desde: '2027-01-04', hasta: '2027-01-08' }), conDos, 'quitar uno que no tiene no cambia nada');
  assert.throws(() => quitarDiaLibre(doc, 'nadie', { desde: '2027-01-08' }), /No existe la persona/);
});
