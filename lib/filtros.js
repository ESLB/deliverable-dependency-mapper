// Filtros y búsqueda de la vista. Módulo puro.

import { ancestros, descendientes } from './arbol.js';
import { pesoNivel } from './reglas.js';
import { normalizarTexto } from './texto.js';

export const FILTROS = ['todos', 'alta', 'por-definir', 'para-empezar'];

/** "Por definir": una hoja pendiente sin estimado o una rama pendiente con el desglose incompleto. */
export function estaPorDefinir(entregable, info) {
  if (!info.pendiente) return false;
  return info.esHoja ? entregable.dias === null : entregable.desgloseIncompleto;
}

/** "Para empezar": una hoja pendiente que no espera a nada, ni ella ni sus ancestros. */
export function estaParaEmpezar(info) {
  return info.esHoja && info.pendiente && !info.bloqueado;
}

/** Palabras de la búsqueda. Un nombre coincide si las contiene todas, en cualquier orden. */
const palabrasDe = (busqueda) => normalizarTexto(busqueda).split(/\s+/).filter(Boolean);

/**
 * Si hay un filtro, una búsqueda o una persona puestos. Mientras los haya, las
 * vistas muestran todo lo que coincide, sin plegar. El foco no cuenta: deja
 * ver árboles enteros, que se siguen plegando como siempre.
 */
export function hayFiltro({ filtro = 'todos', busqueda = '', persona = '' } = {}) {
  return filtro !== 'todos' || palabrasDe(busqueda).length > 0 || persona !== '';
}

function coincide(entregable, info, { filtro, palabras, persona }) {
  // Las personas no se heredan: cuenta solo quien está asignado al propio entregable.
  if (persona !== '' && !entregable.asignados.includes(persona)) return false;
  if (filtro === 'alta' && info.criticidad.valor !== 'alta') return false;
  if (filtro === 'por-definir' && !estaPorDefinir(entregable, info)) return false;
  if (filtro === 'para-empezar' && !estaParaEmpezar(info)) return false;
  if (palabras.length === 0) return true;
  const nombre = normalizarTexto(entregable.nombre);
  return palabras.every((palabra) => nombre.includes(palabra));
}

/**
 * El filtro, la búsqueda, la persona y el foco se suman: un entregable tiene que cumplirlos todos.
 * `persona` es el id de una persona, o '' para no filtrar por persona.
 * `soloPendientes` deja fuera lo hecho y lo despriorizado.
 * `focoPuesto`: si está puesto, deja solo lo marcado y lo que cuelga de ello (ver
 * `idsDelFoco`); sin nada marcado no esconde nada.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {{visibles: Set<string>, coincidencias: Set<string>}}
 * `coincidencias` cumplen todo lo pedido; `visibles` suma a sus ancestros,
 * que se muestran solo para dar contexto.
 */
export function filtrar(derivados, { filtro = 'todos', soloPendientes = false, busqueda = '', persona = '', focoPuesto = false } = {}) {
  const { indice, porId } = derivados;
  const palabras = palabrasDe(busqueda);
  const delFoco = focoPuesto ? idsDelFoco(indice) : null;
  const coincidencias = new Set();
  const visibles = new Set();
  for (const [id, info] of porId) {
    if (delFoco && !delFoco.has(id)) continue;
    if (soloPendientes && !info.pendiente) continue;
    if (!coincide(indice.porId.get(id), info, { filtro, palabras, persona })) continue;
    coincidencias.add(id);
    visibles.add(id);
    for (const ancestro of ancestros(indice, id)) visibles.add(ancestro);
  }
  return { visibles, coincidencias };
}

// ---------------------------------------------------------------------------
// Foco
// ---------------------------------------------------------------------------
//
// Cualquier entregable, de cualquier nivel, se puede marcar (`enFoco`) para
// trabajar con él. Con el foco puesto se ve solo lo marcado y todo lo que
// cuelga de ello; sus ancestros, atenuados, como contexto. Es un filtro más:
// solo esconde. Las cuentas (sumas, duración, plazos, el programa del Gantt,
// el resumen) se siguen haciendo con todo el documento a la vista, así que lo
// enfocado dice lo mismo que sin foco. Las marcas son datos y se guardan en el
// archivo; si el foco está puesto o no es cosa de la pantalla.
//
// Las funciones reciben el índice del documento a la vista: lo oculto por
// «Ocultar privadas» no está, y sus marcas no cuentan.

/**
 * Los ids marcados, en el orden del índice.
 * @param {ReturnType<import('./arbol.js').indexar>} indice
 * @returns {string[]}
 */
export function marcados(indice) {
  return [...indice.porId.values()].filter((e) => e.enFoco).map((e) => e.id);
}

/**
 * Lo que deja ver el foco: lo marcado y todo lo que cuelga de ello. null si no
 * hay nada marcado: un foco sin marcas no esconde nada (quitarlo es cosa de la página).
 * @param {ReturnType<import('./arbol.js').indexar>} indice
 * @returns {Set<string>|null}
 */
export function idsDelFoco(indice) {
  const enFoco = marcados(indice);
  if (enFoco.length === 0) return null;
  return new Set(enFoco.flatMap((id) => [id, ...descendientes(indice, id)]));
}

/**
 * Lo que puede estar en pantalla con el foco puesto: lo de `idsDelFoco` y,
 * como contexto, los ancestros de lo marcado. Lo que no está aquí solo se
 * podría enseñar quitando el foco. null si no hay nada marcado.
 * @param {ReturnType<import('./arbol.js').indexar>} indice
 * @returns {Set<string>|null}
 */
export function alcanceDelFoco(indice) {
  const delFoco = idsDelFoco(indice);
  if (delFoco === null) return null;
  for (const id of marcados(indice)) for (const ancestro of ancestros(indice, id)) delFoco.add(ancestro);
  return delFoco;
}

/**
 * Orden de la lista "Para empezar": primero lo más urgente, después lo más
 * crítico y, a igualdad, el orden del árbol.
 *
 * La urgencia no se hereda, así que cuenta solo la propia: una hoja sin
 * urgencia va después de las que tienen alguna. La criticidad es la efectiva.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {Iterable<string>} ids
 * @returns {string[]}
 */
export function ordenarParaEmpezar(derivados, ids) {
  const { indice, porId } = derivados;
  const lugarEnElArbol = new Map([...porId.keys()].map((id, lugar) => [id, lugar]));
  const urgencia = (id) => pesoNivel(indice.porId.get(id).urgencia);
  const criticidad = (id) => pesoNivel(porId.get(id).criticidad.valor);
  return [...ids].sort(
    (a, b) => urgencia(b) - urgencia(a) || criticidad(b) - criticidad(a) || lugarEnElArbol.get(a) - lugarEnElArbol.get(b),
  );
}
