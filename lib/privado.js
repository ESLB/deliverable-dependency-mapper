// Raíces privadas: lo que no se enseña mientras está puesto «Ocultar privadas».
// Módulo puro.
//
// Solo una raíz se marca como privada, y la marca cubre todo lo que cuelga de
// ella. Ocultar lo privado es trabajar con un documento en el que no está: no
// se ve ni entra en ninguna cuenta. Los datos guardados no cambian.

import { descendientes, indexar } from './arbol.js';

export const esRaizPrivada = (entregable) => entregable.padre === null && entregable.privado === true;

/** Ids de las raíces privadas y de todo lo que cuelga de ellas. */
export function idsPrivados(lista) {
  const indice = indexar(lista);
  const privados = new Set();
  for (const raiz of lista.filter(esRaizPrivada)) {
    privados.add(raiz.id);
    for (const id of descendientes(indice, raiz.id)) privados.add(id);
  }
  return privados;
}

/**
 * El documento sin lo privado, para mostrarlo. No sirve para guardar.
 *
 * - Lo que dependía de algo privado deja de esperarlo: queda como si esa
 *   dependencia no existiera.
 * - La foto del último repaso pierde las hojas que ahora son privadas, para que
 *   la comparación con ella sea solo de lo que se ve.
 * - El historial de repasos va vacío: sus totales son de todo el trabajo y
 *   delatarían cuánto hay oculto.
 *
 * Sin nada privado devuelve el mismo documento.
 *
 * @param {{entregables: object[], repasos?: object[], fotoDeRepaso?: object|null}} doc
 * @param {Set<string>} [privados] los de `idsPrivados`, si ya están calculados
 */
export function documentoSinPrivados(doc, privados = idsPrivados(doc.entregables)) {
  if (privados.size === 0) return doc;
  const esPublico = (id) => !privados.has(id);
  const foto = doc.fotoDeRepaso ?? null;
  return {
    ...doc,
    entregables: doc.entregables
      .filter((e) => esPublico(e.id))
      .map((e) => (e.dependeDe.every(esPublico) ? e : { ...e, dependeDe: e.dependeDe.filter(esPublico) })),
    repasos: [],
    fotoDeRepaso: foto && { ...foto, hojas: Object.fromEntries(Object.entries(foto.hojas).filter(([id]) => esPublico(id))) },
  };
}
