// Filtros y búsqueda de la vista. Módulo puro.

import { ancestros } from './arbol.js';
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

/** Si hay un filtro, una búsqueda o una persona puestos. Mientras los haya, las vistas muestran todo lo que coincide, sin plegar. */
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
 * El filtro, la búsqueda y la persona se suman: un entregable tiene que cumplir los tres.
 * `persona` es el id de una persona, o '' para no filtrar por persona.
 * `soloPendientes` deja fuera lo hecho y lo despriorizado.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {{visibles: Set<string>, coincidencias: Set<string>}}
 * `coincidencias` cumplen todo lo pedido; `visibles` suma a sus ancestros,
 * que se muestran solo para dar contexto.
 */
export function filtrar(derivados, { filtro = 'todos', soloPendientes = false, busqueda = '', persona = '' } = {}) {
  const { indice, porId } = derivados;
  const palabras = palabrasDe(busqueda);
  const coincidencias = new Set();
  const visibles = new Set();
  for (const [id, info] of porId) {
    if (soloPendientes && !info.pendiente) continue;
    if (!coincide(indice.porId.get(id), info, { filtro, palabras, persona })) continue;
    coincidencias.add(id);
    visibles.add(id);
    for (const ancestro of ancestros(indice, id)) visibles.add(ancestro);
  }
  return { visibles, coincidencias };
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
