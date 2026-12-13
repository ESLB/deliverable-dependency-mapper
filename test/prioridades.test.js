import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizar } from '../lib/arbol.js';
import { prioridadesDelFoco, prioridadesEnMarkdown, textoDeLinea, textoDeRuta } from '../lib/prioridades.js';
import { documentoSinPrivados } from '../lib/privado.js';
import { derivar } from '../lib/sumas.js';

const AHORA = '2026-12-13T10:00';
const nombresDePersonas = new Map([
  ['ana', 'Ana'],
  ['luis', 'Luis'],
]);

// «Respaldar la base» va antes que «Elegir servidor» en el árbol, pero lo espera:
// en «Necesita antes» va después.
const documento = () =>
  normalizar({
    personas: [
      { id: 'ana', nombre: 'Ana' },
      { id: 'luis', nombre: 'Luis' },
    ],
    focos: [{ id: 'hoy', nombre: 'Hoy', orden: ['migrar', 'lanzar', 'portada'] }],
    entregables: [
      { id: 'migrar', nombre: 'Migrar los datos', asignados: ['ana', 'luis'], fechaTentativa: '2026-12-20T18:00', focos: ['hoy'] },
      { id: 'material', padre: 'migrar', nombre: 'Preparar material', asignados: ['ana'], fechaTentativa: '2026-12-12T09:00' },
      { id: 'guias', padre: 'material', nombre: 'Imprimir guías', asignados: ['luis'], dias: 1 },
      { id: 'viejo', padre: 'material', nombre: 'Ya hecho', hecho: true },
      { id: 'copiar', padre: 'migrar', nombre: 'Copiar archivos', dias: 2, dependeDe: ['respaldo'] },
      { id: 'respaldo', nombre: 'Respaldar la base', asignados: ['luis'], fechaTentativa: '2026-12-18T18:00', dias: 1, dependeDe: ['servidor'] },
      { id: 'servidor', nombre: 'Elegir servidor', asignados: ['ana'], fechaTentativa: '2026-12-15T18:00', dias: 1 },
      { id: 'web', nombre: 'Web', dependeDe: ['diseno'] },
      { id: 'portada', padre: 'web', nombre: 'Portada', dias: 2, fechaTentativa: '2027-01-05T09:00', focos: ['hoy'] },
      { id: 'diseno', nombre: 'Diseño', dependeDe: ['respaldo'] },
      { id: 'boceto', padre: 'diseno', nombre: 'Boceto', dias: 1 },
      { id: 'colores', padre: 'diseno', nombre: 'Colores', dias: 1, hecho: true },
      { id: 'lanzar', nombre: 'Lanzar', hecho: true, focos: ['hoy'] },
    ],
  });

const prioridades = (doc = documento()) => prioridadesDelFoco(derivar(doc.entregables), doc.focos[0], { nombresDePersonas, ahora: AHORA });
const nombres = (lineas) => lineas.map((linea) => linea.nombre);

test('prioridadesDelFoco: lo marcado en su orden, numerado, con responsables y fecha', () => {
  const lista = prioridades();
  assert.deepEqual(
    lista.map(({ numero, nombre, responsables, fecha, situacion }) => ({ numero, nombre, responsables, fecha, situacion })),
    [
      { numero: 1, nombre: 'Migrar los datos', responsables: ['Ana', 'Luis'], fecha: '20 dic 6pm', situacion: 'pendiente' },
      { numero: 2, nombre: 'Lanzar', responsables: [], fecha: null, situacion: 'hecho' },
      { numero: 3, nombre: 'Portada', responsables: [], fecha: '5 ene 2027 9am', situacion: 'pendiente' },
    ],
  );
});

test('necesita antes: toda la cadena, en el orden en que hay que hacerlo', () => {
  const [migrar, lanzar, portada] = prioridades();
  assert.deepEqual(nombres(migrar.necesitaAntes), ['Elegir servidor', 'Respaldar la base'], 'lo que espera lo de dentro también cuenta, y primero lo que va primero');
  assert.deepEqual(migrar.necesitaAntes[0], { id: 'servidor', nombre: 'Elegir servidor', responsables: ['Ana'], fecha: '15 dic 6pm' });
  // Portada hereda lo que espera su padre (Diseño, una rama): lo pendiente de Diseño y, antes, lo que espera Diseño.
  assert.deepEqual(nombres(portada.necesitaAntes), ['Elegir servidor', 'Respaldar la base', 'Boceto', 'Diseño'], 'la rama después de lo que cuelga de ella; lo hecho no sale');
  assert.deepEqual(lanzar.necesitaAntes, [], 'lo hecho no necesita nada');
});

test('necesita antes: lo que necesitan dos enfocados sale en los dos', () => {
  const [migrar, , portada] = prioridades();
  for (const nombre of ['Elegir servidor', 'Respaldar la base']) {
    assert.ok(nombres(migrar.necesitaAntes).includes(nombre));
    assert.ok(nombres(portada.necesitaAntes).includes(nombre));
  }
});

test('incluye: lo pendiente que cuelga, en el orden del árbol y con su nivel', () => {
  const [migrar, lanzar, portada] = prioridades();
  assert.deepEqual(
    migrar.incluye.map(({ nombre, nivel }) => [nombre, nivel]),
    [
      ['Preparar material', 0],
      ['Imprimir guías', 1],
      ['Copiar archivos', 0],
    ],
    'lo hecho no sale',
  );
  assert.deepEqual(migrar.incluye[1].responsables, ['Luis']);
  assert.deepEqual(portada.incluye, [], 'una hoja no incluye nada');
  assert.deepEqual(lanzar.incluye, []);
});

test('prioridadesDelFoco: con lo privado oculto no sale, ni cuenta en los números', () => {
  const doc = documento();
  const conPrivada = {
    ...doc,
    entregables: doc.entregables.map((e) => (e.id === 'lanzar' ? { ...e, privado: true } : e)),
  };
  const lista = prioridades(documentoSinPrivados(conPrivada));
  assert.deepEqual(lista.map((p) => [p.numero, p.nombre]), [
    [1, 'Migrar los datos'],
    [2, 'Portada'],
  ]);
});

test('ruta: los ancestros del enfocado, de la raíz al padre; nada en una raíz ni en sus líneas', () => {
  const [migrar, lanzar, portada] = prioridades();
  assert.deepEqual(migrar.ruta, []);
  assert.deepEqual(lanzar.ruta, []);
  assert.deepEqual(portada.ruta, ['Web']);
  assert.equal(textoDeRuta(migrar), '');
  assert.ok([...portada.necesitaAntes, ...migrar.incluye].every((linea) => !('ruta' in linea)), 'las líneas de los bloques no llevan ruta');
  const hondo = normalizar({
    focos: [{ id: 'f', nombre: 'F' }],
    entregables: [
      { id: 's', nombre: 'Sistema nuevo' },
      { id: 'f2', padre: 's', nombre: 'Fase 2' },
      { id: 'sin', padre: 'f2', nombre: '  ' },
      { id: 'p', padre: 'sin', nombre: 'Pruebas', focos: ['f'] },
    ],
  });
  const [pruebas] = prioridadesDelFoco(derivar(hondo.entregables), hondo.focos[0], { nombresDePersonas, ahora: AHORA });
  assert.equal(textoDeRuta(pruebas), 'Sistema nuevo › Fase 2 › (sin nombre)');
  assert.equal(prioridadesEnMarkdown('F', [pruebas]), '# Foco: F\n\n## 1. Pruebas\n*Sistema nuevo › Fase 2 › (sin nombre)*\n', 'sin datos detrás, sin el salto de línea');
});

test('ruta: con lo privado oculto no nombra nada oculto', () => {
  const doc = normalizar({
    focos: [{ id: 'f', nombre: 'F' }],
    entregables: [
      { id: 'secreto', nombre: 'Proyecto secreto', privado: true },
      { id: 'x', padre: 'secreto', nombre: 'Dentro', focos: ['f'] },
      { id: 'web', nombre: 'Web' },
      { id: 'y', padre: 'web', nombre: 'Portada', focos: ['f'] },
    ],
  });
  const aLaVista = documentoSinPrivados(doc);
  const lista = prioridadesDelFoco(derivar(aLaVista.entregables), aLaVista.focos[0], { nombresDePersonas, ahora: AHORA });
  assert.deepEqual(lista.map((p) => [p.numero, p.nombre, textoDeRuta(p)]), [[1, 'Portada', 'Web']]);
  assert.ok(!prioridadesEnMarkdown('F', lista).includes('secreto'));
});

test('textoDeLinea: nombre, responsables y fecha, con lo que tenga', () => {
  assert.equal(textoDeLinea({ nombre: 'A', responsables: ['Ana', 'Luis'], fecha: '15 dic 6pm' }), 'A — Ana, Luis — 15 dic 6pm');
  assert.equal(textoDeLinea({ nombre: 'A', responsables: [], fecha: '15 dic 6pm' }), 'A — 15 dic 6pm');
  assert.equal(textoDeLinea({ nombre: 'A', responsables: [], fecha: null }), 'A');
});

test('prioridadesEnMarkdown: lo mismo que se ve, listo para pegar', () => {
  assert.equal(
    prioridadesEnMarkdown('Hoy', prioridades()),
    [
      '# Foco: Hoy',
      '',
      '## 1. Migrar los datos',
      'Ana, Luis · 20 dic 6pm',
      '',
      '**Necesita antes**',
      '1. Elegir servidor — Ana — 15 dic 6pm',
      '2. Respaldar la base — Luis — 18 dic 6pm',
      '',
      '**Incluye**',
      '- Preparar material — Ana — 12 dic 9am',
      '  - Imprimir guías — Luis',
      '- Copiar archivos',
      '',
      '## 2. Lanzar',
      'hecho',
      '',
      '## 3. Portada',
      '*Web*  ',
      '5 ene 2027 9am',
      '',
      '**Necesita antes**',
      '1. Elegir servidor — Ana — 15 dic 6pm',
      '2. Respaldar la base — Luis — 18 dic 6pm',
      '3. Boceto',
      '4. Diseño',
      '',
    ].join('\n'),
  );
});

test('prioridadesEnMarkdown: escapa el formato de los nombres; sin nada marcado lo dice', () => {
  const doc = normalizar({ focos: [{ id: 'f', nombre: 'Pedido *urgente*' }], entregables: [{ id: 'a', nombre: 'Revisar [borrador]_v2', focos: ['f'] }] });
  const texto = prioridadesEnMarkdown(doc.focos[0].nombre, prioridadesDelFoco(derivar(doc.entregables), doc.focos[0], { nombresDePersonas, ahora: AHORA }));
  assert.equal(texto, '# Foco: Pedido \\*urgente\\*\n\n## 1. Revisar \\[borrador\\]\\_v2\n');
  assert.equal(prioridadesEnMarkdown('Hoy', []), '# Foco: Hoy\n\nSin nada marcado.\n');
});
