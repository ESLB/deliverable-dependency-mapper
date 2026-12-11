// Tags: un nombre y un color para organizar los entregables a la vista. Módulo
// puro: ninguna función modifica lo que recibe; los cambios devuelven un
// documento nuevo y lanzan Error (con mensaje para mostrar) si no se pueden hacer.
//
// Los tags viven en una lista propia del documento y cada entregable nombra el
// suyo por su id. Por eso cambiar el nombre o el color de un tag lo cambia en
// todos los entregables que lo llevan, y eliminarlo los deja sin tag.
//
// Un entregable lleva un tag o ninguno, y el tag no se hereda: es de ese
// entregable, no de lo que cuelga de él ni de su padre. No entra en ninguna cuenta.

import { normalizarTexto } from './texto.js';

/** Un color como lo da un selector de color: "#" y seis cifras hexadecimales. */
export const esColor = (valor) => typeof valor === 'string' && /^#[0-9a-f]{6}$/i.test(valor);

/** Colores que se proponen para un tag nuevo, en este orden. Se puede elegir cualquier otro. */
export const COLORES_SUGERIDOS = ['#14b8a6', '#ec4899', '#8b5cf6', '#22a559', '#3b82f6', '#f59e0b', '#84cc16', '#f97316', '#e5484d', '#64748b'];

/** El primer color sugerido que ningún tag usa todavía; si se usan todos, vuelve a empezar la ronda. */
export function colorSugerido(tags) {
  const usados = new Set(tags.map((tag) => tag.color.toLowerCase()));
  return COLORES_SUGERIDOS.find((color) => !usados.has(color)) ?? COLORES_SUGERIDOS[tags.length % COLORES_SUGERIDOS.length];
}

const limpiar = (nombre) => (typeof nombre === 'string' ? nombre.trim().replace(/\s+/g, ' ') : '');

/** El nombre ya limpio. No puede estar vacío ni repetir el de otro tag (sin fijarse en mayúsculas ni tildes). */
function exigirNombre(tags, nombre, salvoId = null) {
  const limpio = limpiar(nombre);
  if (limpio === '') throw new Error('El tag necesita un nombre.');
  const clave = normalizarTexto(limpio);
  if (tags.some((tag) => tag.id !== salvoId && normalizarTexto(tag.nombre) === clave)) {
    throw new Error(`Ya hay un tag llamado «${limpio}».`);
  }
  return limpio;
}

/** El color en minúsculas. Dos tags sí pueden compartir color. */
function exigirColor(color) {
  if (!esColor(color)) throw new Error('El color del tag debe ser como "#3b82f6".');
  return color.toLowerCase();
}

function exigirTag(doc, id) {
  const tag = doc.tags.find((t) => t.id === id);
  if (!tag) throw new Error(`No existe el tag «${id}».`);
  return tag;
}

/** Agrega un tag al final de la lista. */
export function agregarTag(doc, { id, nombre, color }) {
  if (typeof id !== 'string' || id === '') throw new Error('El tag necesita un id.');
  if (doc.tags.some((tag) => tag.id === id)) throw new Error(`Ya existe un tag con el id «${id}».`);
  return { ...doc, tags: [...doc.tags, { id, nombre: exigirNombre(doc.tags, nombre), color: exigirColor(color) }] };
}

/**
 * Cambia el nombre, el color o los dos. Como los entregables nombran al tag
 * por su id, el cambio se ve en todos los que lo llevan.
 * @param {{nombre?: string, color?: string}} cambios
 */
export function cambiarTag(doc, id, cambios) {
  const tag = exigirTag(doc, id);
  const nombre = 'nombre' in cambios ? exigirNombre(doc.tags, cambios.nombre, id) : tag.nombre;
  const color = 'color' in cambios ? exigirColor(cambios.color) : tag.color;
  if (nombre === tag.nombre && color === tag.color) return doc;
  return { ...doc, tags: doc.tags.map((t) => (t.id === id ? { ...t, nombre, color } : t)) };
}

/** Elimina un tag y deja sin tag a los entregables que lo llevaban. */
export function eliminarTag(doc, id) {
  exigirTag(doc, id);
  return {
    ...doc,
    tags: doc.tags.filter((tag) => tag.id !== id),
    entregables: doc.entregables.map((e) => (e.tag === id ? { ...e, tag: null } : e)),
  };
}

/** Le pone un tag a un entregable, sea hoja o rama, en lugar del que tuviera. `null` se lo quita. */
export function ponerTag(doc, entregableId, tagId) {
  const entregable = doc.entregables.find((e) => e.id === entregableId);
  if (!entregable) throw new Error(`No existe el entregable «${entregableId}».`);
  if (tagId !== null) exigirTag(doc, tagId);
  if (entregable.tag === tagId) return doc;
  return { ...doc, entregables: doc.entregables.map((e) => (e.id === entregableId ? { ...e, tag: tagId } : e)) };
}

/** Copia de la lista en orden alfabético, sin fijarse en mayúsculas ni tildes. */
export function ordenarTags(tags) {
  return [...tags].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
}

/**
 * Cuántos entregables llevan cada tag.
 * @param {{tags: {id: string}[], entregables: {tag: string|null}[]}} doc
 * @returns {Map<string, number>} con todos los tags del documento, también los que nadie lleva
 */
export function usoDeTags(doc) {
  const uso = new Map(doc.tags.map((tag) => [tag.id, 0]));
  for (const e of doc.entregables) {
    if (uso.has(e.tag)) uso.set(e.tag, uso.get(e.tag) + 1);
  }
  return uso;
}
