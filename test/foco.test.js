import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicar, normalizar } from '../lib/arbol.js';
import { alcanceDelFoco, dependenciasDelFoco, filtrar, hayFiltro, idsDelFoco, marcados } from '../lib/filtros.js';
import { filasPorEntregable, gruposPorPersona } from '../lib/filas-gantt.js';
import { programar } from '../lib/gantt.js';
import { eliminarFoco } from '../lib/focos.js';
import { documentoSinPrivados } from '../lib/privado.js';
import { raicesConBarraEncima } from '../lib/separadores.js';
import { derivar, pendientesQueCuelgan } from '../lib/sumas.js';

// Diciembre de 2026: lunes 7.
const AHORA = '2026-12-07T09:00';
const PERSONAS = [
  { id: 'ana', nombre: 'Ana' },
  { id: 'luis', nombre: 'Luis' },
];

// Cuatro raíces: a, con una barra debajo; b; c, también con barra; y d.
// a: a1 (con a11 y a12) y a2. b: b1 y b2. c: c1. d es una raíz sola.
// a2 espera a b1, así que su fecha depende de lo que hay fuera de a.
const ENTREGABLES = [
  { id: 'a', nombre: 'Alfa', separador: true },
  { id: 'a1', padre: 'a', nombre: 'Diseño' },
  { id: 'a11', padre: 'a1', nombre: 'Bocetos', dias: 2, asignados: ['ana'] },
  { id: 'a12', padre: 'a1', nombre: 'Maqueta', dias: 3, asignados: ['luis'], hecho: true },
  { id: 'a2', padre: 'a', nombre: 'Textos', dias: 1, asignados: ['ana'], dependeDe: ['b1'] },
  { id: 'b', nombre: 'Beta' },
  { id: 'b1', padre: 'b', nombre: 'Contrato', dias: 4, asignados: ['ana'] },
  { id: 'b2', padre: 'b', nombre: 'Textos legales', dias: 2, asignados: ['luis'] },
  { id: 'c', nombre: 'Gamma', separador: true },
  { id: 'c1', padre: 'c', nombre: 'Encuesta', dias: 1, asignados: ['luis'] },
  { id: 'd', nombre: 'Delta', dias: 2 },
];

/** El foco de las pruebas: el único del documento, el inicial. */
const F = 'foco';
/** Lo que pide filtrar con el foco puesto. */
const PUESTO = { focoPuesto: true, focoActivo: F };

/** El documento con `marcas` marcadas en el foco. */
function preparar(marcas = [], entregables = ENTREGABLES) {
  const doc = normalizar({ personas: PERSONAS, entregables: entregables.map((e) => (marcas.includes(e.id) ? { ...e, focos: [F] } : e)) });
  const derivados = derivar(doc.entregables);
  return { doc, derivados, programa: programar(doc, derivados, AHORA) };
}

const ordenados = (conjunto) => [...conjunto].sort();
const todos = ordenados(ENTREGABLES.map((e) => e.id));

test('marcados e idsDelFoco: lo marcado, de cualquier nivel, y todo lo que cuelga de ello', () => {
  const ids = (marcas) => idsDelFoco(preparar(marcas).derivados.indice, F);
  assert.deepEqual(marcados(preparar(['d', 'a11', 'b']).derivados.indice, F), ['a11', 'b', 'd'], 'en el orden del árbol');
  assert.deepEqual(ordenados(ids(['a'])), ['a', 'a1', 'a11', 'a12', 'a2'], 'una raíz');
  assert.deepEqual(ordenados(ids(['a1'])), ['a1', 'a11', 'a12'], 'una rama');
  assert.deepEqual(ordenados(ids(['a11', 'd'])), ['a11', 'd'], 'hojas');
  assert.deepEqual(ordenados(ids(['a', 'a1'])), ['a', 'a1', 'a11', 'a12', 'a2'], 'algo marcado dentro de otro marcado no suma nada');
  assert.equal(ids([]), null, 'sin marcas, nada que restringir');
});

test('alcanceDelFoco: lo del foco y, como contexto, los ancestros de lo marcado', () => {
  const alcance = (marcas) => alcanceDelFoco(preparar(marcas).derivados, F);
  assert.deepEqual(ordenados(alcance(['a11'])), ['a', 'a1', 'a11']);
  assert.deepEqual(ordenados(alcance(['a1', 'c1'])), ['a', 'a1', 'a11', 'a12', 'c', 'c1']);
  assert.equal(alcance([]), null);
});

test('filtrar con foco: una hoja marcada se ve con sus ancestros atenuados; una rama, con todo lo suyo', () => {
  const { derivados } = preparar(['a11', 'b']);
  const { visibles, coincidencias } = filtrar(derivados, PUESTO);
  assert.deepEqual(ordenados(coincidencias), ['a11', 'b', 'b1', 'b2']);
  assert.deepEqual(ordenados(visibles), ['a', 'a1', 'a11', 'b', 'b1', 'b2'], 'a y a1 solo dan contexto');
  assert.ok(!visibles.has('a12') && !visibles.has('a2'), 'los hermanos sin marcar no se ven');
  assert.deepEqual(ordenados(filtrar(derivados, { focoPuesto: false }).visibles), todos, 'con el foco quitado, las marcas no esconden nada');
  assert.deepEqual(ordenados(filtrar(derivados).visibles), todos);
  assert.deepEqual(ordenados(filtrar(preparar().derivados, PUESTO).visibles), todos, 'un foco sin marcas no esconde nada');
  assert.deepEqual(ordenados(filtrar(preparar(['a', 'b', 'c', 'd']).derivados, PUESTO).visibles), todos, 'con todas las raíces marcadas, todo');
});

test('filtrar con foco se suma a la búsqueda, la persona, el filtro y «Solo pendientes»', () => {
  const { derivados } = preparar(['a', 'c1']);
  // «Textos» está en a y en b: con foco, solo la de lo marcado.
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos' }).coincidencias), ['a2', 'b2']);
  assert.deepEqual(ordenados(filtrar(derivados, { busqueda: 'textos', ...PUESTO }).coincidencias), ['a2']);
  assert.deepEqual(ordenados(filtrar(derivados, { persona: 'luis', ...PUESTO }).coincidencias), ['a12', 'c1']);
  // a2 espera a b1: b1, que no espera a nada, entra por dependencia y está para empezar.
  assert.deepEqual(ordenados(filtrar(derivados, { filtro: 'para-empezar', ...PUESTO }).coincidencias), ['a11', 'b1', 'c1']);
  assert.ok(!filtrar(derivados, { soloPendientes: true, ...PUESTO }).visibles.has('a12'), 'lo hecho sigue fuera');
  assert.equal(filtrar(derivados, { busqueda: 'legales', ...PUESTO }).visibles.size, 0, 'si no queda nada, no queda nada');
  // Una hoja marcada que oculta «Solo pendientes» no deja a sus ancestros de contexto.
  assert.equal(filtrar(preparar(['a12']).derivados, { soloPendientes: true, ...PUESTO }).visibles.size, 0);
});

test('el foco no cuenta como filtro: lo marcado se sigue plegando', () => {
  assert.equal(hayFiltro(PUESTO), false);
  assert.equal(hayFiltro({ ...PUESTO, busqueda: 'x' }), true);
});

test('las marcas no cambian ninguna cuenta', () => {
  const sin = preparar();
  const con = preparar(['a11', 'b', 'c']);
  assert.deepEqual(con.derivados.resumen, sin.derivados.resumen);
  for (const id of todos) assert.deepEqual(con.derivados.porId.get(id).suma, sin.derivados.porId.get(id).suma);
  assert.deepEqual([...con.programa.porId], [...sin.programa.porId], 'el programa del Gantt, igual');
});

test('solo cuentan las marcas del documento a la vista: lo privado oculto no', () => {
  const lista = ENTREGABLES.map((e) => (e.id === 'c' ? { ...e, privado: true } : e));
  const { doc } = preparar(['c1', 'b2'], lista);
  const aLaVista = documentoSinPrivados(doc);
  const derivados = derivar(aLaVista.entregables);
  assert.deepEqual(marcados(derivados.indice, F), ['b2']);
  assert.deepEqual(ordenados(filtrar(derivados, PUESTO).visibles), ['b', 'b2']);
  const soloPrivada = derivar(documentoSinPrivados(preparar(['c1'], lista).doc).entregables);
  assert.equal(idsDelFoco(soloPrivada.indice, F), null, 'si lo único marcado está oculto, no hay foco');
});

test('separadores con foco: entre las raíces que se ven, según el documento entero', () => {
  const barras = (marcas) => {
    const { doc, derivados } = preparar(marcas);
    return [...raicesConBarraEncima(doc.entregables, filtrar(derivados, PUESTO).visibles)];
  };
  assert.deepEqual(barras([]), ['b', 'd'], 'sin marcas, la barra de a separa a b y la de c separa a d');
  assert.deepEqual(barras(['a', 'b']), ['b']);
  assert.deepEqual(barras(['a11', 'c1']), ['c'], 'una raíz de contexto también cuenta: la barra de a separa a c aunque b no se vea');
  assert.deepEqual(barras(['b2', 'd']), ['d'], 'la de c, que no se ve, separa a b de d');
  assert.deepEqual(barras(['b', 'c']), [], 'tras la última, nada');
  assert.deepEqual(barras(['a1']), [], 'con una sola raíz, ninguna barra');
});

test('Gantt con foco: mismas fechas que sin él, solo menos filas', () => {
  const { doc, derivados, programa } = preparar(['a1', 'c1']);
  const conFoco = filtrar(derivados, PUESTO);
  const conBarra = raicesConBarraEncima(doc.entregables, conFoco.visibles);
  const filas = filasPorEntregable(derivados, programa, { visibles: conFoco.visibles, colapsados: new Set(), filtroActivo: false, conBarra });
  assert.deepEqual(filas.map((f) => f.id), ['a', 'a1', 'a11', 'c', 'c1'], 'lo hecho no tiene barra; a y c, de contexto');
  assert.deepEqual(filas.filter((f) => f.separador).map((f) => f.id), ['c']);
  const todas = filasPorEntregable(derivados, programa, { visibles: filtrar(derivados).visibles, colapsados: new Set(), filtroActivo: false, conBarra: new Set() });
  assert.ok(filas.every((f) => todas.some((t) => t.id === f.id)), 'ninguna fila nueva: solo menos');
  // El programa se hace siempre con todo: a2 sigue esperando a b1, que no se ve.
  assert.ok(programa.porId.get('a2').inicio >= programa.porId.get('b1').fin);
  const porPersona = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: conFoco.coincidencias, persona: '' });
  assert.deepEqual(porPersona.map((g) => [g.persona, g.hojas]), [['ana', ['a11']], ['luis', ['c1']]], 'en «Por persona», solo las tareas de lo marcado');
});

test('duplicar algo marcado: la copia no nace en ningún foco y el original sigue en los suyos', () => {
  const { doc } = preparar(['a', 'a1']);
  const { lista, ids } = duplicar(doc.entregables, 'a', (usados) => `x${usados.length}`);
  const porId = new Map(lista.map((e) => [e.id, e]));
  assert.deepEqual(porId.get(ids.get('a')).focos, []);
  assert.deepEqual(porId.get(ids.get('a1')).focos, [], 'tampoco lo de dentro');
  assert.deepEqual(porId.get('a').focos, [F]);
});

test('pendientesQueCuelgan: lo que se da por hecho al marcar una rama', () => {
  const lista = [
    ...ENTREGABLES,
    { id: 'b3', padre: 'b', nombre: 'Ya no', dias: 1, despriorizado: true },
  ];
  const { derivados } = preparar([], lista);
  // a1 (pendiente), a11 y a2; a12 ya está hecha.
  assert.equal(pendientesQueCuelgan(derivados, 'a'), 3);
  assert.equal(pendientesQueCuelgan(derivados, 'a1'), 1);
  assert.equal(pendientesQueCuelgan(derivados, 'b'), 2, 'lo despriorizado no cuenta');
  assert.equal(pendientesQueCuelgan(derivados, 'a11'), 0, 'de una hoja no cuelga nada');
});

// ---------------------------------------------------------------------------
// Lo que el foco trae por dependencia
// ---------------------------------------------------------------------------

// Lanzamiento (l) espera a cosas de otras raíces:
// - l1 espera a s1, que espera a s2: una cadena (l1 ← s1 ← s2). s3 no hace falta.
// - lg, una rama, espera a x1: lo hereda lg1.
// - l4 espera a la rama rr: de ella hace falta rr1; rr2 está hecha y rr3 despriorizada.
// - l5 espera a h1, hecha (que esperaba a h3), y a h2, despriorizada: nada la bloquea.
// La rama m tiene a m1, que espera a s3. Y w1, en otra raíz, espera a l1.
const CON_DEPENDENCIAS = [
  { id: 'l', nombre: 'Lanzamiento' },
  { id: 'l1', padre: 'l', nombre: 'Anuncio', dias: 1, dependeDe: ['s1'] },
  { id: 'lg', padre: 'l', nombre: 'Prensa', dependeDe: ['x1'] },
  { id: 'lg1', padre: 'lg', nombre: 'Nota de prensa', dias: 1 },
  { id: 'l4', padre: 'l', nombre: 'Rodaje', dias: 1, dependeDe: ['rr'] },
  { id: 'l5', padre: 'l', nombre: 'Cierre', dias: 1, dependeDe: ['h1', 'h2'] },
  { id: 's', nombre: 'Sistemas' },
  { id: 's1', padre: 's', nombre: 'Servidor', dias: 2, dependeDe: ['s2'] },
  { id: 's2', padre: 's', nombre: 'Red', dias: 1, asignados: ['luis'] },
  { id: 's3', padre: 's', nombre: 'Copias', dias: 1 },
  { id: 'x', nombre: 'Externos' },
  { id: 'x1', padre: 'x', nombre: 'Permiso', dias: 3 },
  { id: 'r', nombre: 'Recursos' },
  { id: 'rr', padre: 'r', nombre: 'Kit' },
  { id: 'rr1', padre: 'rr', nombre: 'Cámaras', dias: 1 },
  { id: 'rr2', padre: 'rr', nombre: 'Luces', dias: 1, hecho: true },
  { id: 'rr3', padre: 'rr', nombre: 'Drones', dias: 1, despriorizado: true },
  { id: 'h', nombre: 'Varios' },
  { id: 'h1', padre: 'h', nombre: 'Hecho', dias: 1, hecho: true, dependeDe: ['h3'] },
  { id: 'h2', padre: 'h', nombre: 'Ya no', dias: 1, despriorizado: true },
  { id: 'h3', padre: 'h', nombre: 'Suelto', dias: 1 },
  { id: 'm', nombre: 'Mantenimiento' },
  { id: 'm1', padre: 'm', nombre: 'Revisión', dias: 1, dependeDe: ['s3'] },
  { id: 'w', nombre: 'Espera' },
  { id: 'w1', padre: 'w', nombre: 'Después del anuncio', dias: 1, dependeDe: ['l1'] },
];

/** Lo traído por dependencia con `marcas`, como [id, marcados que lo esperan], ordenado. */
function traidos(marcas, entregables = CON_DEPENDENCIAS) {
  return [...dependenciasDelFoco(preparar(marcas, entregables).derivados, F)].sort(([a], [b]) => a.localeCompare(b));
}
const conCambio = (id, cambio) => CON_DEPENDENCIAS.map((e) => (e.id === id ? { ...e, ...cambio } : e));

test('dependenciasDelFoco: una cadena entra entera, y no lo que no hace falta', () => {
  assert.deepEqual(traidos(['l1']), [['s1', ['l1']], ['s2', ['l1']]], 'l1 ← s1 ← s2; s3, no');
  assert.deepEqual(traidos([]), [], 'sin marcas, nada');
});

test('dependenciasDelFoco: la dependencia de un ancestro de lo marcado también bloquea', () => {
  assert.deepEqual(traidos(['lg1']), [['x1', ['lg1']]]);
});

test('dependenciasDelFoco: de una dependencia que es una rama, ella y lo pendiente que cuelga de ella', () => {
  assert.deepEqual(traidos(['l4']), [['rr', ['l4']], ['rr1', ['l4']]], 'rr2 está hecha y rr3 despriorizada');
});

test('dependenciasDelFoco: lo que espera algo que cuelga de lo marcado', () => {
  assert.deepEqual(traidos(['m']), [['s3', ['m']]]);
  assert.deepEqual(traidos(['l']), [['rr', ['l']], ['rr1', ['l']], ['s1', ['l']], ['s2', ['l']], ['x1', ['l']]], 'una raíz marcada trae lo de todas sus ramas');
});

test('dependenciasDelFoco: lo hecho y lo despriorizado no bloquea, ni lo que ello esperaba', () => {
  assert.deepEqual(traidos(['l5']), [], 'ni h1, ni h2, ni h3, que esperaba h1');
  assert.deepEqual(traidos(['l1'], conCambio('s1', { hecho: true })), [], 'hecha s1, l1 ya no espera a nada, tampoco a s2');
  assert.deepEqual(traidos(['l1'], conCambio('s2', { despriorizado: true })), [['s1', ['l1']]]);
  assert.deepEqual(traidos(['l1'], conCambio('l1', { dependeDe: [] })), [], 'sin la dependencia, nada');
});

test('dependenciasDelFoco: lo que espera a lo marcado no entra', () => {
  const { visibles } = filtrar(preparar(['l1'], CON_DEPENDENCIAS).derivados, PUESTO);
  assert.ok(!visibles.has('w1') && !visibles.has('w'));
});

test('dependenciasDelFoco: lo marcado no se repite, y cada traído dice todo lo marcado que lo espera', () => {
  const { derivados } = preparar(['l1', 's1'], CON_DEPENDENCIAS);
  assert.deepEqual([...dependenciasDelFoco(derivados, F)], [['s2', ['l1', 's1']]], 's1 está marcada: no se trae');
  assert.deepEqual(marcados(derivados.indice, F), ['l1', 's1'], 'traer no marca');
  assert.deepEqual(derivados.indice.porId.get('s2').focos, []);
  assert.deepEqual(traidos(['l', 'l1']), traidos(['l']).map(([id, esperan]) => [id, id.startsWith('s') ? ['l', 'l1'] : esperan]), 'lo marcado dentro de otro marcado también lo espera');
});

test('filtrar con foco: lo traído se ve entero y sus ancestros, atenuados', () => {
  const { derivados } = preparar(['l1'], CON_DEPENDENCIAS);
  const { visibles, coincidencias, porDependencia } = filtrar(derivados, PUESTO);
  assert.deepEqual(ordenados(coincidencias), ['l1', 's1', 's2']);
  assert.deepEqual(ordenados(visibles), ['l', 'l1', 's', 's1', 's2'], 'l y s, de contexto');
  assert.deepEqual([...porDependencia.keys()], ['s1', 's2']);
  assert.equal(filtrar(derivados, { focoPuesto: false }).porDependencia.size, 0, 'sin el foco puesto, nada traído');
  // Se suma a lo demás, como siempre.
  assert.deepEqual(ordenados(filtrar(derivados, { ...PUESTO, persona: 'luis' }).coincidencias), ['s2']);
  assert.deepEqual(ordenados(filtrar(derivados, { ...PUESTO, busqueda: 'servidor' }).visibles), ['s', 's1']);
  assert.deepEqual(ordenados(filtrar(derivados, { ...PUESTO, filtro: 'para-empezar' }).coincidencias), ['s2'], 'lo que bloquea y ya se puede empezar');
});

test('alcanceDelFoco: incluye lo traído y sus ancestros', () => {
  const alcance = alcanceDelFoco(preparar(['l1'], CON_DEPENDENCIAS).derivados, F);
  assert.deepEqual(ordenados(alcance), ['l', 'l1', 's', 's1', 's2']);
  const conRama = alcanceDelFoco(preparar(['l4'], CON_DEPENDENCIAS).derivados, F);
  assert.deepEqual(ordenados(conRama), ['l', 'l4', 'r', 'rr', 'rr1']);
});

test('lo traído desde una raíz privada oculta no aparece', () => {
  const { doc } = preparar(['l1'], conCambio('s', { privado: true }));
  const derivados = derivar(documentoSinPrivados(doc).entregables);
  assert.equal(dependenciasDelFoco(derivados, F).size, 0);
  assert.deepEqual(ordenados(filtrar(derivados, PUESTO).visibles), ['l', 'l1']);
});

test('Gantt con lo traído: sus filas, en su sitio y con sus fechas; en «Por persona», en el grupo de su persona', () => {
  const { doc, derivados, programa } = preparar(['l1'], CON_DEPENDENCIAS);
  const sinMarcas = preparar([], CON_DEPENDENCIAS);
  assert.deepEqual([...programa.porId], [...sinMarcas.programa.porId], 'las mismas fechas');
  const conFoco = filtrar(derivados, PUESTO);
  const conBarra = raicesConBarraEncima(doc.entregables, conFoco.visibles);
  const filas = filasPorEntregable(derivados, programa, { visibles: conFoco.visibles, colapsados: new Set(), filtroActivo: false, conBarra });
  assert.deepEqual(filas.map((f) => f.id), ['l', 'l1', 's', 's1', 's2']);
  const porPersona = gruposPorPersona(derivados, programa, { personas: PERSONAS, coincidencias: conFoco.coincidencias, persona: '' });
  assert.deepEqual(porPersona.map((g) => [g.persona, g.hojas]), [['luis', ['s2']], [null, ['s1', 'l1']]], 'por orden de inicio: s1 va antes que l1, que la espera');
});

// ---------------------------------------------------------------------------
// Varios focos
// ---------------------------------------------------------------------------

/** ENTREGABLES con dos focos: «Hoy» (a11, b) y «Comité» (b, c1). b está en los dos. */
function conDosFocos() {
  const focosDe = { a11: ['hoy'], b: ['hoy', 'comite'], c1: ['comite'] };
  const doc = normalizar({
    personas: PERSONAS,
    focos: [{ id: 'hoy', nombre: 'Hoy' }, { id: 'comite', nombre: 'Comité' }],
    entregables: ENTREGABLES.map((e) => (focosDe[e.id] ? { ...e, focos: focosDe[e.id] } : e)),
  });
  return { doc, derivados: derivar(doc.entregables) };
}
const puesto = (foco) => ({ focoPuesto: true, focoActivo: foco });

test('varios focos: cada uno deja ver solo lo suyo, y lo que está en dos sale en los dos', () => {
  const { derivados } = conDosFocos();
  assert.deepEqual(marcados(derivados.indice, 'hoy'), ['a11', 'b']);
  assert.deepEqual(marcados(derivados.indice, 'comite'), ['b', 'c1']);
  assert.deepEqual(ordenados(filtrar(derivados, puesto('hoy')).coincidencias), ['a11', 'b', 'b1', 'b2']);
  assert.deepEqual(ordenados(filtrar(derivados, puesto('comite')).coincidencias), ['b', 'b1', 'b2', 'c1']);
  assert.deepEqual(ordenados(alcanceDelFoco(derivados, 'comite')), ['b', 'b1', 'b2', 'c', 'c1'], 'lo de «Hoy» no entra en el alcance de «Comité»');
  assert.deepEqual(ordenados(filtrar(derivados, { focoPuesto: false, focoActivo: 'hoy' }).visibles), todos, 'sin ponerlo, el activo no esconde nada');
});

test('varios focos: lo traído por dependencia es de lo marcado en el foco activo', () => {
  // a2, de «Comité», espera a b1; a11, de «Hoy», no espera a nada.
  const focosDe = { a11: ['hoy'], a2: ['comite'] };
  const doc = normalizar({
    focos: [{ id: 'hoy', nombre: 'Hoy' }, { id: 'comite', nombre: 'Comité' }],
    personas: PERSONAS,
    entregables: ENTREGABLES.map((e) => (focosDe[e.id] ? { ...e, focos: focosDe[e.id] } : e)),
  });
  const derivados = derivar(doc.entregables);
  assert.equal(dependenciasDelFoco(derivados, 'hoy').size, 0);
  assert.deepEqual([...dependenciasDelFoco(derivados, 'comite')], [['b1', ['a2']]]);
  assert.deepEqual([...filtrar(derivados, puesto('comite')).porDependencia.keys()], ['b1']);
  assert.equal(filtrar(derivados, puesto('hoy')).porDependencia.size, 0);
});

test('un foco sin marcas, o que no existe, no esconde nada', () => {
  const { derivados } = conDosFocos();
  const vacio = normalizar({ ...conDosFocos().doc, focos: [...conDosFocos().doc.focos, { id: 'nada', nombre: 'Nada' }] });
  const conVacio = derivar(vacio.entregables);
  assert.deepEqual(marcados(conVacio.indice, 'nada'), []);
  assert.equal(idsDelFoco(conVacio.indice, 'nada'), null);
  assert.equal(alcanceDelFoco(conVacio, 'nada'), null);
  assert.equal(dependenciasDelFoco(conVacio, 'nada').size, 0);
  assert.deepEqual(ordenados(filtrar(conVacio, puesto('nada')).visibles), todos);
  assert.equal(alcanceDelFoco(derivados, 'borrado'), null, 'uno que no existe, igual');
  assert.deepEqual(ordenados(filtrar(derivados, puesto('borrado')).visibles), todos);
});

test('eliminar un foco: lo suyo deja de estar marcado y los demás focos no cambian', () => {
  const { doc } = conDosFocos();
  const sinHoy = eliminarFoco(doc, 'hoy');
  const derivados = derivar(sinHoy.entregables);
  assert.deepEqual(marcados(derivados.indice, 'hoy'), []);
  assert.equal(alcanceDelFoco(derivados, 'hoy'), null);
  assert.deepEqual(marcados(derivados.indice, 'comite'), ['b', 'c1']);
  assert.deepEqual(ordenados(filtrar(derivados, puesto('comite')).coincidencias), ['b', 'b1', 'b2', 'c1']);
});

test('varios focos: solo cuentan las marcas a la vista, foco por foco', () => {
  const { doc } = conDosFocos();
  const conPrivada = { ...doc, entregables: doc.entregables.map((e) => (e.id === 'c' ? { ...e, privado: true } : e)) };
  const derivados = derivar(documentoSinPrivados(conPrivada).entregables);
  assert.deepEqual(marcados(derivados.indice, 'comite'), ['b'], 'c1 es privada y está oculta');
  assert.deepEqual(marcados(derivados.indice, 'hoy'), ['a11', 'b']);
});
