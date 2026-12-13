import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  actualizar,
  agregarDependencia,
  ancestros,
  cambiarPadre,
  candidatosADependencia,
  candidatosAPadre,
  completar,
  crear,
  crearDetrasDe,
  descendientes,
  documentoVacio,
  duplicar,
  eliminar,
  erroresDeDependencias,
  indexar,
  meterUnNivel,
  mover,
  normalizar,
  nuevoId,
  quitarDependencia,
  sacarUnNivel,
  validar,
} from '../lib/arbol.js';
import { filtrar } from '../lib/filtros.js';
import { derivar } from '../lib/sumas.js';

// a ─┬─ a1 ─── a1x
//    └─ a2
// b
const base = () =>
  [
    { id: 'a', nombre: 'A' },
    { id: 'a1', padre: 'a', nombre: 'A1' },
    { id: 'a1x', padre: 'a1', nombre: 'A1X' },
    { id: 'a2', padre: 'a', nombre: 'A2' },
    { id: 'b', nombre: 'B' },
  ].map(completar);

const ids = (lista) => lista.map((e) => e.id);
const doc = (entregables) => ({ version: 1, revision: 0, entregables });

test('indexar: raíces, hijos en el orden de la lista, ancestros y descendientes', () => {
  const indice = indexar(base());
  assert.deepEqual(indice.hijos.get(null), ['a', 'b']);
  assert.deepEqual(indice.hijos.get('a'), ['a1', 'a2']);
  assert.deepEqual(ancestros(indice, 'a1x'), ['a1', 'a']);
  assert.deepEqual(descendientes(indice, 'a'), ['a1', 'a1x', 'a2']);
});

test('validar: el documento vacío y el de base son válidos', () => {
  assert.deepEqual(validar(documentoVacio()), []);
  assert.deepEqual(validar(doc(base())), []);
});

test('validar: detecta estructura y campos incorrectos', () => {
  assert.equal(validar(null).length, 1);
  assert.match(validar({ version: 2, revision: 0, entregables: [] })[0], /Versión no soportada/);
  assert.match(validar({ version: 1, revision: 0, entregables: {} })[0], /lista/);
  const con = (cambios) => validar(doc([completar({ id: 'a', nombre: 'A', ...cambios })]));
  assert.match(con({ criticidad: 'urgente' })[0], /criticidad/);
  assert.match(con({ urgencia: 3 })[0], /urgencia/);
  assert.match(con({ dias: -1 })[0], /dias/);
  assert.match(con({ dias: '3' })[0], /dias/);
  assert.match(con({ hecho: 'sí' })[0], /hecho/);
  assert.match(con({ despriorizado: 1 })[0], /despriorizado/);
  assert.match(con({ fechaTentativa: '2026-12-15' })[0], /fechaTentativa/);
  assert.match(con({ fechaTentativa: '2026-12-15T10:00' })[0], /fechaTentativa/, 'solo valen las 9, las 14 y las 18');
  assert.deepEqual(con({ fechaTentativa: '2026-12-15T14:00' }), []);
  assert.match(con({ nombre: 7 })[0], /nombre/);
});

test('validar: detecta ids repetidos, padres inexistentes y ciclos de padres', () => {
  assert.match(validar(doc([completar({ id: 'a' }), completar({ id: 'a' })]))[0], /repetido/);
  assert.match(validar(doc([completar({ id: 'a', padre: 'z' })]))[0], /no existe/);
  const ciclo = [completar({ id: 'a', padre: 'b' }), completar({ id: 'b', padre: 'a' })];
  assert.match(validar(doc(ciclo))[0], /ciclo/);
});

test('validar: detecta dependencias inválidas', () => {
  const con = (id, dependeDe) => validar(doc(base().map((e) => (e.id === id ? { ...e, dependeDe } : e))));
  assert.match(con('a', ['zzz'])[0], /no existe/);
  assert.match(con('a', ['a'])[0], /sí mismo/);
  assert.match(con('a1x', ['a'])[0], /ancestro/);
  assert.match(con('a', ['a1x'])[0], /descendiente/);
  assert.deepEqual(con('a1x', ['a2']), []);
});

test('validar: detecta bloqueos circulares, también los que pasan por la jerarquía', () => {
  const directo = base().map((e) =>
    e.id === 'a2' ? { ...e, dependeDe: ['b'] } : e.id === 'b' ? { ...e, dependeDe: ['a2'] } : e,
  );
  assert.match(validar(doc(directo))[0], /Bloqueo circular/);

  // «a» depende de «b» (sus hijos heredan el bloqueo) y «b» depende de un hijo de «a».
  const heredado = base().map((e) =>
    e.id === 'a' ? { ...e, dependeDe: ['b'] } : e.id === 'b' ? { ...e, dependeDe: ['a2'] } : e,
  );
  assert.match(validar(doc(heredado))[0], /Bloqueo circular/);
});

test('normalizar: rellena los campos opcionales omitidos', () => {
  const normal = normalizar({ entregables: [{ id: 'a', nombre: 'A' }] });
  assert.deepEqual(validar(normal), []);
  assert.deepEqual(normal.entregables[0], {
    id: 'a',
    padre: null,
    nombre: 'A',
    criticidad: null,
    urgencia: null,
    dias: null,
    estimacionInicial: null,
    revisadoEl: null,
    paralelizable: false,
    fechaTentativa: null,
    inicio: null,
    tamano: null,
    desgloseIncompleto: false,
    hecho: false,
    despriorizado: false,
    privado: false,
    separador: false,
    nota: '',
    dependeDe: [],
    asignados: [],
    tag: null,
    focos: [],
  });
  assert.deepEqual(normal.personas, [], 'un documento sin personas vale como una lista vacía');
  assert.deepEqual(normal.tags, [], 'un documento sin tags vale como una lista vacía');
  assert.deepEqual(normal.repasos, [], 'un documento sin repasos vale como una lista vacía');
  assert.equal(normal.fotoDeRepaso, null);
  assert.deepEqual(normal.feriados, [], 'un documento sin feriados vale como una lista vacía');
  assert.deepEqual(documentoVacio(), { version: 1, revision: 0, personas: [], tags: [], focos: [{ id: 'foco', nombre: 'Foco', orden: [] }], feriados: [], entregables: [], repasos: [], fotoDeRepaso: null });
});

test('validar: la estimación inicial, el momento de la revisión y la marca de paralelizable', () => {
  const con = (campos) => validar(doc([completar({ id: 'a', ...campos })]));
  assert.deepEqual(con({ estimacionInicial: 5, revisadoEl: '2026-12-10T16:40', paralelizable: true }), []);
  assert.match(con({ estimacionInicial: -1 })[0], /«estimacionInicial»/);
  assert.match(con({ estimacionInicial: '5' })[0], /«estimacionInicial»/);
  assert.match(con({ revisadoEl: '2026-12-10' })[0], /«revisadoEl»/);
  assert.match(con({ revisadoEl: '2026-02-30T10:00' })[0], /«revisadoEl»/);
  assert.match(con({ paralelizable: 'sí' })[0], /«paralelizable»/);
});

test('validar: los repasos y la foto del último', () => {
  const repaso = { fecha: '2026-12-10T16:40', faltan: 38, sinDefinir: 2, hechos: 4, despriorizados: 0, avance: null, reestimacion: null, alcance: null };
  const con = (extra) => validar({ ...doc([completar({ id: 'a' })]), ...extra });
  assert.deepEqual(con({ repasos: [repaso, { ...repaso, avance: 6, reestimacion: -1.5, alcance: 3 }], fotoDeRepaso: { fecha: '2026-12-10T16:40', hojas: { a: 3, b: null } } }), []);
  assert.deepEqual(con({ repasos: [], fotoDeRepaso: null }), []);
  assert.match(con({ repasos: {} })[0], /«repasos» debe ser una lista/);
  assert.match(con({ repasos: [{ ...repaso, fecha: 'ayer' }] })[0], /Repaso n.º 1: «fecha»/);
  assert.match(con({ repasos: [{ ...repaso, faltan: -1 }] })[0], /«faltan»/);
  assert.match(con({ repasos: [{ ...repaso, sinDefinir: 1.5 }] })[0], /«sinDefinir»/);
  assert.match(con({ repasos: [{ ...repaso, avance: 'mucho' }] })[0], /«avance»/);
  assert.match(con({ fotoDeRepaso: { fecha: '2026-12-10T16:40' } })[0], /«fotoDeRepaso»/);
  assert.match(con({ fotoDeRepaso: { fecha: '2026-12-10T16:40', hojas: { a: 'tres' } } })[0], /«fotoDeRepaso.hojas»/);
});

test('crear: agrega como último hijo y mantiene el orden en profundidad', () => {
  const lista = crear(base(), { id: 'a3', padre: 'a', nombre: 'A3' });
  assert.deepEqual(ids(lista), ['a', 'a1', 'a1x', 'a2', 'a3', 'b']);
  assert.throws(() => crear(base(), { id: 'a', nombre: 'otra' }), /Ya existe/);
  assert.throws(() => crear(base(), { id: 'n', padre: 'zzz' }), /No existe/);
});

test('nuevoId: no repite ids existentes', () => {
  const lista = base();
  const id = nuevoId(lista);
  assert.match(id, /^[a-z0-9]{6}$/);
  assert.ok(!ids(lista).includes(id));
});

test('actualizar: cambia campos sin tocar la lista original y rechaza valores inválidos', () => {
  const original = base();
  const lista = actualizar(original, 'a1', { nombre: 'Nuevo', dias: 2.5, criticidad: 'alta' });
  assert.equal(lista[1].nombre, 'Nuevo');
  assert.equal(lista[1].dias, 2.5);
  assert.equal(original[1].nombre, 'A1');
  assert.throws(() => actualizar(original, 'a1', { dias: -3 }), /dias/);
  assert.throws(() => actualizar(original, 'a1', { padre: 'b' }), /padre/);
  assert.throws(() => actualizar(original, 'zzz', { nombre: 'x' }), /No existe/);
});

test('actualizar: valida las dependencias', () => {
  const lista = actualizar(base(), 'a2', { dependeDe: ['a1'] });
  assert.deepEqual(lista.find((e) => e.id === 'a2').dependeDe, ['a1']);
  assert.throws(() => actualizar(lista, 'a1', { dependeDe: ['a2'] }), /Bloqueo circular/);
  assert.throws(() => actualizar(lista, 'a1x', { dependeDe: ['a'] }), /ancestro/);
  assert.throws(() => actualizar(lista, 'a1', { dependeDe: ['zzz'] }), /No existe/);
});

test('eliminar: quita el subárbol y las dependencias que lo apuntaban', () => {
  const conDependencia = actualizar(base(), 'b', { dependeDe: ['a1x'] });
  const lista = eliminar(conDependencia, 'a1');
  assert.deepEqual(ids(lista), ['a', 'a2', 'b']);
  assert.deepEqual(lista.find((e) => e.id === 'b').dependeDe, []);
  assert.deepEqual(validar(doc(lista)), []);
});

test('mover: sube y baja entre hermanos, llevando el subárbol', () => {
  assert.deepEqual(ids(mover(base(), 'a2', -1)), ['a', 'a2', 'a1', 'a1x', 'b']);
  assert.deepEqual(ids(mover(base(), 'a', 1)), ['b', 'a', 'a1', 'a1x', 'a2']);
  const lista = base();
  assert.equal(mover(lista, 'a1', -1), lista, 'el primero no sube más');
  assert.equal(mover(lista, 'b', 1), lista, 'el último no baja más');
});

test('cambiarPadre: mueve el subárbol y rechaza ciclos', () => {
  const lista = cambiarPadre(base(), 'a1', 'b');
  assert.deepEqual(ids(lista), ['a', 'a2', 'b', 'a1', 'a1x']);
  assert.deepEqual(ids(cambiarPadre(base(), 'a1x', null)), ['a', 'a1', 'a2', 'b', 'a1x']);
  assert.throws(() => cambiarPadre(base(), 'a', 'a1x'), /descendientes/);
  assert.throws(() => cambiarPadre(base(), 'a', 'a'), /propio padre/);
});

test('cambiarPadre: rechaza el cambio si deja una dependencia inválida', () => {
  const lista = actualizar(base(), 'a2', { dependeDe: ['b'] });
  assert.throws(() => cambiarPadre(lista, 'a2', 'b'), /ancestro/);
});

test('candidatos: a padre excluye al subárbol; a dependencia excluye lo que rompería una regla', () => {
  assert.deepEqual(candidatosAPadre(base(), 'a1'), ['a', 'a2', 'b']);
  const lista = actualizar(base(), 'a2', { dependeDe: ['a1'] });
  // «a1» no puede depender de su padre, de su hijo ni de «a2», que ya depende de él.
  assert.deepEqual(candidatosADependencia(lista, 'a1'), ['b']);
  assert.deepEqual(candidatosADependencia(lista, 'a2'), ['a1x', 'b']);
});

test('candidatosADependencia: da lo mismo que probar uno por uno y validar, en árboles al azar', () => {
  // La cuenta de una pasada contra la regla tal cual: agregar cada uno y validar.
  const probandoUnoPorUno = (lista, id) => {
    const e = lista.find((x) => x.id === id);
    return lista
      .filter((otro) => otro.id !== id && !e.dependeDe.includes(otro.id))
      .filter((otro) => {
        const prueba = lista.map((x) => (x.id === id ? { ...x, dependeDe: [...x.dependeDe, otro.id] } : x));
        return erroresDeDependencias(indexar(prueba)).length === 0;
      })
      .map((otro) => otro.id);
  };
  // Generador con semilla, para que un fallo se pueda repetir.
  let semilla = 7;
  const azar = (n) => {
    semilla = (semilla * 1103515245 + 12345) % 2 ** 31;
    return semilla % n;
  };
  for (let vuelta = 0; vuelta < 40; vuelta++) {
    let lista = [];
    for (let i = 0; i < 14; i++) {
      const padre = i === 0 || azar(4) === 0 ? null : `e${azar(i)}`;
      lista.push(completar({ id: `e${i}`, padre, nombre: `E${i}` }));
    }
    lista = normalizar({ entregables: lista }).entregables;
    // Dependencias al azar, solo las que dejan el documento válido.
    for (let intento = 0; intento < 12; intento++) {
      const id = `e${azar(14)}`;
      const otro = `e${azar(14)}`;
      try {
        lista = agregarDependencia(lista, id, otro);
      } catch {
        // No valía: se prueba otra.
      }
    }
    for (const { id } of lista) assert.deepEqual(candidatosADependencia(lista, id), probandoUnoPorUno(lista, id), `vuelta ${vuelta}, ${id}`);
  }
});

test('mover: pasa de largo a los hermanos ocultos', () => {
  // Raíces: a, b, c, d; b y c no se ven.
  const lista = [...base(), completar({ id: 'c', nombre: 'C' }), completar({ id: 'd', nombre: 'D' })];
  const ocultos = new Set(['b', 'c']);
  const raices = (nueva) => indexar(nueva).hijos.get(null);
  assert.deepEqual(raices(mover(lista, 'a', 1, ocultos)), ['b', 'c', 'd', 'a'], 'queda al otro lado del primero que se ve');
  assert.deepEqual(raices(mover(lista, 'd', -1, ocultos)), ['d', 'a', 'b', 'c']);
  assert.deepEqual(ids(mover(lista, 'a', 1, ocultos)).slice(-4), ['a', 'a1', 'a1x', 'a2'], 'lleva su subárbol');
  assert.equal(mover(lista, 'a', 1, new Set(['b', 'c', 'd'])), lista, 'si en ese sentido solo hay ocultos, no se mueve');
});

test('privado: solo vale en una raíz', () => {
  assert.deepEqual(validar(doc(actualizar(base(), 'a', { privado: true }))), []);
  assert.throws(() => actualizar(base(), 'a1', { privado: true }), /raíz/);
  assert.throws(() => crear(base(), { id: 'z', padre: 'a', privado: true }), /raíz/);
  assert.match(validar(doc(base().map((e) => (e.id === 'a1' ? { ...e, privado: true } : e))))[0], /privado/);
  assert.match(validar(doc(base().map((e) => (e.id === 'a' ? { ...e, privado: 'sí' } : e))))[0], /privado/);
});

test('cambiarPadre: una raíz privada deja de serlo al colgarla de otro', () => {
  const lista = actualizar(base(), 'b', { privado: true });
  const movida = cambiarPadre(lista, 'b', 'a');
  assert.equal(indexar(movida).porId.get('b').privado, false);
  assert.deepEqual(validar(doc(movida)), []);
  assert.equal(indexar(cambiarPadre(movida, 'b', null)).porId.get('b').privado, false, 'al volver a ser raíz no recupera la marca');
});

test('separador: solo vale en una raíz, como «privado»', () => {
  assert.deepEqual(validar(doc(actualizar(base(), 'a', { separador: true }))), []);
  assert.throws(() => actualizar(base(), 'a1', { separador: true }), /raíz/);
  assert.throws(() => crear(base(), { id: 'z', padre: 'a', separador: true }), /raíz/);
  assert.match(validar(doc(base().map((e) => (e.id === 'a1' ? { ...e, separador: true } : e))))[0], /separador/);
  assert.match(validar(doc(base().map((e) => (e.id === 'a' ? { ...e, separador: 'sí' } : e))))[0], /separador/);
});

test('separador: al leer un archivo, uno fuera de una raíz se quita en vez de invalidarlo', () => {
  // Así lo deja una versión anterior a los separadores al colgar de otro una raíz que lo llevaba.
  const leido = normalizar(doc(base().map((e) => (e.id === 'a' || e.id === 'a1' ? { ...e, separador: true } : e))));
  assert.deepEqual(validar(leido), []);
  assert.equal(indexar(leido.entregables).porId.get('a1').separador, false);
  assert.equal(indexar(leido.entregables).porId.get('a').separador, true, 'el de una raíz se conserva');
});

test('separador: una raíz lo pierde al colgarla de otro o al meterla un nivel', () => {
  const lista = actualizar(base(), 'b', { separador: true });
  const movida = cambiarPadre(lista, 'b', 'a');
  assert.equal(indexar(movida).porId.get('b').separador, false);
  assert.deepEqual(validar(doc(movida)), []);
  assert.equal(indexar(cambiarPadre(movida, 'b', null)).porId.get('b').separador, false, 'al volver a ser raíz no lo recupera');
  assert.equal(indexar(meterUnNivel(lista, 'b')).porId.get('b').separador, false);
  const conSeparador = actualizar(base(), 'a', { separador: true });
  assert.equal(indexar(sacarUnNivel(conSeparador, 'a1')).porId.get('a1').separador, false, 'lo que sale a la raíz no lo trae');
  assert.equal(indexar(mover(conSeparador, 'a', 1)).porId.get('a').separador, true, 'moverla entre raíces no lo quita');
});

test('agregarDependencia y quitarDependencia: de una en una, con las mismas reglas', () => {
  const lista = agregarDependencia(base(), 'a2', 'b');
  assert.deepEqual(indexar(lista).porId.get('a2').dependeDe, ['b']);
  assert.equal(agregarDependencia(lista, 'a2', 'b'), lista, 'ya la tenía');
  assert.deepEqual(indexar(agregarDependencia(lista, 'a2', 'a1')).porId.get('a2').dependeDe, ['b', 'a1']);
  assert.throws(() => agregarDependencia(lista, 'a2', 'a'), /ancestro/);
  assert.throws(() => agregarDependencia(lista, 'a2', 'no-existe'), /No existe/);
  assert.deepEqual(indexar(quitarDependencia(lista, 'a2', 'b')).porId.get('a2').dependeDe, []);
  assert.equal(quitarDependencia(lista, 'a2', 'a1'), lista, 'no la tenía');
});

test('crearDetrasDe: nace como hermano, justo detrás de él y de lo que cuelga de él', () => {
  assert.deepEqual(ids(crearDetrasDe(base(), 'a1', { id: 'n', nombre: 'N' })), ['a', 'a1', 'a1x', 'n', 'a2', 'b']);
  assert.deepEqual(ids(crearDetrasDe(base(), 'a2', { id: 'n' })), ['a', 'a1', 'a1x', 'a2', 'n', 'b'], 'detrás del último');
  const raiz = crearDetrasDe(base(), 'a', { id: 'n', padre: 'b', criticidad: 'media' });
  assert.deepEqual(indexar(raiz).hijos.get(null), ['a', 'n', 'b'], 'el padre es el del hermano, no el de los datos');
  assert.equal(indexar(raiz).porId.get('n').criticidad, 'media');
  assert.deepEqual(validar(doc(raiz)), []);
  assert.throws(() => crearDetrasDe(base(), 'zzz', { id: 'n' }), /No existe/);
  assert.throws(() => crearDetrasDe(base(), 'a1', { id: 'a2' }), /Ya existe/);
});

test('meterUnNivel: pasa a ser el último hijo de su hermano anterior, con su subárbol', () => {
  const lista = meterUnNivel(base(), 'a2');
  assert.deepEqual(indexar(lista).hijos.get('a1'), ['a1x', 'a2']);
  assert.deepEqual(ids(lista), ['a', 'a1', 'a1x', 'a2', 'b']);
  const raiz = meterUnNivel(base(), 'b');
  assert.deepEqual(indexar(raiz).hijos.get('a'), ['a1', 'a2', 'b']);
  assert.deepEqual(validar(doc(raiz)), []);
  const original = base();
  assert.equal(meterUnNivel(original, 'a1'), original, 'sin hermano anterior no cambia nada');
  assert.equal(meterUnNivel(original, 'a'), original);
});

test('meterUnNivel: sigue las reglas de cambiar de padre', () => {
  const privada = actualizar(base(), 'b', { privado: true });
  assert.equal(indexar(meterUnNivel(privada, 'b')).porId.get('b').privado, false, 'una raíz privada pierde la marca');
  const conDependencia = actualizar(base(), 'b', { dependeDe: ['a'] });
  assert.throws(() => meterUnNivel(conDependencia, 'b'), /ancestro/, 'no puede quedar colgando de lo que espera');
});

test('meterUnNivel: el hermano anterior es el anterior que se ve', () => {
  // Raíces: a, b, c; b no se ve.
  const lista = [...base(), completar({ id: 'c', nombre: 'C' })];
  assert.deepEqual(indexar(meterUnNivel(lista, 'c', new Set(['b']))).hijos.get('a'), ['a1', 'a2', 'c']);
  assert.equal(meterUnNivel(lista, 'b', new Set(['a', 'a1', 'a1x', 'a2'])), lista, 'si todos los anteriores están ocultos, no cambia nada');
});

test('meterUnNivel y mover: un hermano hecho que «Solo pendientes» deja fuera no cuenta', () => {
  // Raíces: a, b (hecho), c. Con «Solo pendientes», b no se ve.
  const lista = [...actualizar(base(), 'b', { hecho: true }), completar({ id: 'c', nombre: 'C' })];
  const { visibles } = filtrar(derivar(lista), { soloPendientes: true });
  const noSeVen = new Set(ids(lista).filter((id) => !visibles.has(id)));
  assert.deepEqual([...noSeVen], ['b']);
  const metido = meterUnNivel(lista, 'c', noSeVen);
  assert.deepEqual(indexar(metido).hijos.get('a'), ['a1', 'a2', 'c'], 'cuelga del anterior que se ve, no del hecho');
  assert.equal(indexar(metido).porId.get('c').hecho, false);
  assert.deepEqual(indexar(mover(lista, 'c', -1, noSeVen)).hijos.get(null), ['c', 'a', 'b'], 'sube por encima del anterior que se ve');

  // Raíces: b (hecho), c. Sin hermano anterior que se vea, no cambia nada.
  const sinAnterior = lista.filter((e) => e.padre === null && e.id !== 'a');
  const ocultos = new Set(ids(sinAnterior).filter((id) => !filtrar(derivar(sinAnterior), { soloPendientes: true }).visibles.has(id)));
  assert.equal(meterUnNivel(sinAnterior, 'c', ocultos), sinAnterior);
  assert.equal(mover(sinAnterior, 'c', -1, ocultos), sinAnterior);
});

test('sacarUnNivel: pasa a ser hermano de su padre, justo detrás de él', () => {
  const lista = sacarUnNivel(base(), 'a1x');
  assert.deepEqual(indexar(lista).hijos.get('a'), ['a1', 'a1x', 'a2']);
  assert.deepEqual(ids(lista), ['a', 'a1', 'a1x', 'a2', 'b']);
  const raiz = sacarUnNivel(base(), 'a1');
  assert.deepEqual(indexar(raiz).hijos.get(null), ['a', 'a1', 'b'], 'de una raíz sale como raíz, justo detrás de ella');
  assert.deepEqual(ids(raiz), ['a', 'a2', 'a1', 'a1x', 'b'], 'con su subárbol');
  assert.deepEqual(validar(doc(raiz)), []);
  const original = base();
  assert.equal(sacarUnNivel(original, 'b'), original, 'una raíz no se saca más');
});

test('sacarUnNivel: sigue las reglas de cambiar de padre', () => {
  // Fuera de una raíz privada, lo que sale a la raíz no es privado: la marca no se hereda al salir.
  const privada = actualizar(base(), 'a', { privado: true });
  const fuera = sacarUnNivel(privada, 'a1');
  assert.equal(indexar(fuera).porId.get('a1').privado, false);
  assert.deepEqual(validar(doc(fuera)), []);
  const conDependencia = actualizar(base(), 'a1x', { dependeDe: ['b'] });
  assert.deepEqual(indexar(sacarUnNivel(conDependencia, 'a1x')).porId.get('a1x').dependeDe, ['b'], 'conserva sus dependencias');
});

test('validar y actualizar: el inicio y el tamaño', () => {
  const con = (campos) => validar(doc([completar({ id: 'a', ...campos })]));
  assert.deepEqual(con({ inicio: '2027-01-04', tamano: 'grande' }), []);
  assert.match(con({ inicio: '2027-01-04T09:00' })[0], /«inicio» debe ser un día como "2026-12-15", o null/);
  assert.match(con({ inicio: '2027-02-30' })[0], /«inicio» debe ser un día/);
  assert.match(con({ tamano: 'enorme' })[0], /«tamano» debe ser minimo, pequeno, mediano, grande o null/);
  assert.match(con({ tamano: 'toString' })[0], /«tamano» debe ser/);

  const lista = base();
  const cambiada = actualizar(lista, 'a', { inicio: '2027-01-04', tamano: 'mediano' });
  assert.equal(cambiada.find((e) => e.id === 'a').inicio, '2027-01-04');
  assert.equal(cambiada.find((e) => e.id === 'a').tamano, 'mediano');
  assert.equal(lista.find((e) => e.id === 'a').inicio, null, 'no toca la lista original');
  assert.equal(actualizar(cambiada, 'a', { inicio: null, tamano: null }).find((e) => e.id === 'a').tamano, null);
  assert.throws(() => actualizar(lista, 'a', { tamano: 'x' }), /«tamano» debe ser/);
  assert.throws(() => actualizar(lista, 'a', { inicio: 'lunes' }), /«inicio» debe ser/);
});

test('normalizar y validar: feriados y días libres', () => {
  const leido = normalizar({
    feriados: [{ desde: '2026-12-25' }, { desde: '2026-12-08', hasta: '2026-12-08', parte: 'tarde' }],
    personas: [{ id: 'ana', nombre: 'Ana', libres: [{ desde: '2027-01-04', hasta: '2027-01-08' }] }, { id: 'luis', nombre: 'Luis' }],
    entregables: [],
  });
  assert.deepEqual(leido.feriados, [
    { desde: '2026-12-08', hasta: '2026-12-08', parte: 'tarde' },
    { desde: '2026-12-25', hasta: '2026-12-25', parte: 'dia' },
  ], 'se ordenan por «desde» y se rellena lo omitido');
  assert.deepEqual(leido.personas[0].libres, [{ desde: '2027-01-04', hasta: '2027-01-08', parte: 'dia' }]);
  assert.deepEqual(leido.personas[1].libres, [], 'una persona de antes no tiene días libres');
  assert.deepEqual(validar(leido), []);

  const con = (cambios) => validar({ ...documentoVacio(), ...cambios });
  assert.match(con({ feriados: 'navidad' })[0], /«feriados» debe ser una lista/);
  assert.match(con({ feriados: [{ desde: '2026-12-25', hasta: '2026-12-24', parte: 'dia' }] })[0], /Feriado n\.º 1: «hasta» no puede ser anterior a «desde»/);
  assert.match(con({ feriados: [{ desde: '2026-12-25', hasta: '2026-12-25', parte: 'noche' }] })[0], /Feriado n\.º 1: «parte» debe ser dia, manana o tarde/);
  assert.match(con({ personas: [{ id: 'ana', nombre: 'Ana', libres: [{ desde: 'x', hasta: '2026-12-25', parte: 'dia' }] }] })[0], /Persona «ana», día libre n\.º 1: «desde» debe ser un día/);
  assert.match(con({ personas: [{ id: 'ana', nombre: 'Ana', libres: {} }] })[0], /Persona «ana»: «libres» debe ser una lista/);
  assert.deepEqual(validar({ version: 1, revision: 0, entregables: [] }), [], 'un documento de antes, sin feriados, sigue siendo válido');
});

// Ids previsibles para las pruebas de `duplicar`: c1, c2… en el orden en que se piden.
const idsEnOrden = () => {
  let n = 0;
  return () => `c${++n}`;
};

test('duplicar: copia el subárbol como hermano, justo detrás, en el mismo orden y con ids nuevos', () => {
  const { lista, ids: copias } = duplicar(base(), 'a', idsEnOrden());
  assert.deepEqual([...copias], [['a', 'c1'], ['a1', 'c2'], ['a1x', 'c3'], ['a2', 'c4']]);
  assert.deepEqual(ids(lista), ['a', 'a1', 'a1x', 'a2', 'c1', 'c2', 'c3', 'c4', 'b']);
  const indice = indexar(lista);
  assert.deepEqual(indice.hijos.get(null), ['a', 'c1', 'b']);
  assert.deepEqual(indice.hijos.get('c1'), ['c2', 'c4']);
  assert.deepEqual(indice.hijos.get('c2'), ['c3']);
  assert.equal(indice.porId.get('c1').nombre, 'A (copia)', 'el de arriba lleva « (copia)»');
  assert.equal(indice.porId.get('c3').nombre, 'A1X', 'los de abajo, el mismo nombre');
  assert.deepEqual(validar(doc(lista)), []);
  assert.equal(base().length, 5, 'no toca la lista original');

  const hoja = duplicar(base(), 'a1x', idsEnOrden()).lista;
  assert.deepEqual(ids(hoja), ['a', 'a1', 'a1x', 'c1', 'a2', 'b'], 'una hoja: su hermano siguiente');
  assert.equal(indexar(hoja).porId.get('c1').padre, 'a1');
  assert.throws(() => duplicar(base(), 'zzz', idsEnOrden()), /No existe/);
  assert.throws(() => duplicar(base(), 'b', () => 'a'), /repetido/, 'un id que ya existe no vale');
});

test('duplicar: copia lo que define el trabajo y reinicia lo que describe el avance', () => {
  const lista = base().map((e) => (e.id === 'a1'
    ? completar({ ...e, criticidad: 'alta', urgencia: 'media', dias: 4, estimacionInicial: 6, revisadoEl: '2026-12-10T16:40', paralelizable: true, desgloseIncompleto: true, nota: '- paso', asignados: ['ana'], tag: 'diseno', tamano: 'grande', inicio: '2027-01-04', fechaTentativa: '2027-02-01T18:00', hecho: true, despriorizado: true })
    : e.id === 'a1x' ? completar({ ...e, dias: 2, estimacionInicial: 3, revisadoEl: '2026-12-10T16:40', hecho: true }) : e));
  const { lista: nueva, ids: copias } = duplicar(lista, 'a1', idsEnOrden());
  const indice = indexar(nueva);
  const copia = indice.porId.get(copias.get('a1'));
  assert.deepEqual(
    { ...copia, id: 'a1', nombre: 'A1' },
    { ...indice.porId.get('a1'), hecho: false, despriorizado: false, estimacionInicial: null, revisadoEl: null },
    'todo igual menos el avance',
  );
  const hija = indice.porId.get(copias.get('a1x'));
  assert.equal(hija.dias, 2);
  assert.deepEqual([hija.hecho, hija.estimacionInicial, hija.revisadoEl], [false, null, null], 'también abajo');
  assert.equal(indice.porId.get('a1').hecho, true, 'el original sigue como estaba');
  assert.notEqual(copia.asignados, indice.porId.get('a1').asignados, 'las listas no se comparten');
  const personas = [{ id: 'ana', nombre: 'Ana' }];
  const tags = [{ id: 'diseno', nombre: 'Diseño', color: '#8b5cf6' }];
  assert.deepEqual(validar({ ...doc(nueva), personas, tags }), []);
});

test('duplicar: las dependencias de dentro pasan a la copia; las de fuera se conservan', () => {
  // a2 espera a a1x (dentro de a) y a b (fuera); b espera a a1 (lo de fuera que esperaba al original).
  let lista = agregarDependencia(base(), 'a2', 'a1x');
  lista = agregarDependencia(lista, 'a2', 'b');
  lista = agregarDependencia(lista, 'b', 'a1');
  // Lo de dentro que espera a algo de fuera que a su vez espera al original no hace un ciclo.
  const { lista: nueva, ids: copias } = duplicar(lista, 'a', idsEnOrden());
  const indice = indexar(nueva);
  assert.deepEqual(indice.porId.get(copias.get('a2')).dependeDe, [copias.get('a1x'), 'b']);
  assert.deepEqual(indice.porId.get('a2').dependeDe, ['a1x', 'b'], 'el original no cambia');
  assert.deepEqual(indice.porId.get('b').dependeDe, ['a1'], 'lo de fuera sigue esperando al original');
  assert.deepEqual(validar(doc(nueva)), []);
});

test('duplicar: la copia de una raíz conserva privada y separador, y el original no cambia', () => {
  const lista = base().map((e) => (e.id === 'a' ? { ...e, privado: true, separador: true } : e));
  const { lista: nueva, ids: copias } = duplicar(lista, 'a', idsEnOrden());
  const indice = indexar(nueva);
  const copia = indice.porId.get(copias.get('a'));
  assert.equal(copia.privado, true);
  assert.equal(copia.separador, true, 'la copia lo copia todo, también la barra');
  assert.deepEqual(indice.porId.get('a'), lista.find((e) => e.id === 'a'), 'el original queda como estaba, con su barra');
  assert.equal(indice.porId.get('a').privado, true);
  assert.deepEqual(validar(doc(nueva)), []);
  const sinBarra = duplicar(base(), 'a', idsEnOrden()).lista;
  assert.equal(sinBarra.some((e) => e.separador), false, 'sin separador, no aparece ninguno');
});

test('duplicar: un nombre vacío da «(copia)»; con nuevoId, ids que no chocan', () => {
  const lista = base().map((e) => (e.id === 'b' ? { ...e, nombre: '' } : e));
  const { lista: nueva, ids: copias } = duplicar(lista, 'b', idsEnOrden());
  assert.equal(indexar(nueva).porId.get(copias.get('b')).nombre, '(copia)');
  const conAzar = duplicar(base(), 'a', nuevoId);
  assert.equal(new Set(ids(conAzar.lista)).size, 9);
  assert.deepEqual(validar(doc(conAzar.lista)), []);
});
