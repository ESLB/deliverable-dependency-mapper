// Filtros de la vista. Módulo puro.

import { ancestros } from './arbol.js';

export const FILTROS = ['todos', 'alta', 'por-definir'];

/** "Por definir": una hoja pendiente sin estimado o una rama pendiente con el desglose incompleto. */
export function estaPorDefinir(entregable, info) {
  if (info.hecho) return false;
  return info.esHoja ? entregable.dias === null : entregable.desgloseIncompleto;
}

function coincide(entregable, info, filtro) {
  if (filtro === 'alta') return info.criticidad.valor === 'alta';
  if (filtro === 'por-definir') return estaPorDefinir(entregable, info);
  return true;
}

/**
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {{visibles: Set<string>, coincidencias: Set<string>}}
 * `coincidencias` cumplen el filtro; `visibles` suma a sus ancestros, que se
 * muestran solo para dar contexto.
 */
export function filtrar(derivados, { filtro = 'todos', ocultarHechos = false } = {}) {
  const { indice, porId } = derivados;
  const coincidencias = new Set();
  const visibles = new Set();
  for (const [id, info] of porId) {
    if (ocultarHechos && info.hecho) continue;
    if (!coincide(indice.porId.get(id), info, filtro)) continue;
    coincidencias.add(id);
    visibles.add(id);
    for (const ancestro of ancestros(indice, id)) visibles.add(ancestro);
  }
  return { visibles, coincidencias };
}
