// Focos: grupos con nombre de lo que se marca para trabajar con ello («Hoy»,
// «Pedido de Ana», «Comité»). Módulo puro: ninguna función modifica lo que
// recibe; los cambios devuelven un documento nuevo y lanzan Error (con mensaje
// para mostrar) si no se pueden hacer.
//
// Los focos viven en una lista propia del documento y cada entregable nombra
// por su id los focos en los que está (`focos`): puede estar en varios a la
// vez. Como con las personas, cambiar un nombre lo cambia en todas partes y
// eliminar un foco lo quita de todo lo marcado en él. Siempre hay al menos
// uno: quien nunca crea otro trabaja con el foco de siempre, «Foco».
//
// Las marcas son datos (van en el archivo y se deshacen). Qué foco está activo
// y si se ve solo lo suyo es cosa de la pantalla (ver app.js); lo que deja ver
// un foco, de filtros.js.

import { normalizarTexto } from './texto.js';

/** El foco con el que nace un documento, y el que recibe uno que no trae ninguno. */
export const FOCO_INICIAL = Object.freeze({ id: 'foco', nombre: 'Foco' });

/**
 * La lista de focos al leer: si falta o está vacía, la del foco inicial. Una
 * que no es una lista se deja como está, para que la validación lo diga.
 */
export function focosAlLeer(focos) {
  if (focos === undefined || focos === null || (Array.isArray(focos) && focos.length === 0)) return [{ ...FOCO_INICIAL }];
  return focos;
}

/**
 * Un entregable de un archivo de antes de los focos traía `enFoco`: si estaba
 * marcado, pasa a estar en `primero` (el primer foco del documento). El campo
 * desaparece siempre.
 */
export function sinEnFoco(e, primero) {
  if (!('enFoco' in e)) return e;
  const { enFoco, ...resto } = e;
  const focos = Array.isArray(resto.focos) ? resto.focos : [];
  const pasar = enFoco === true && typeof primero === 'string' && !focos.includes(primero);
  return pasar ? { ...resto, focos: [...focos, primero] } : resto;
}

const limpiar = (nombre) => (typeof nombre === 'string' ? nombre.trim().replace(/\s+/g, ' ') : '');

/** El nombre ya limpio. No puede estar vacío ni repetir el de otro foco (sin fijarse en mayúsculas ni tildes). */
function exigirNombre(focos, nombre, salvoId = null) {
  const limpio = limpiar(nombre);
  if (limpio === '') throw new Error('El foco necesita un nombre.');
  const clave = normalizarTexto(limpio);
  if (focos.some((f) => f.id !== salvoId && normalizarTexto(f.nombre) === clave)) {
    throw new Error(`Ya hay un foco llamado «${limpio}».`);
  }
  return limpio;
}

function exigirFoco(doc, id) {
  const foco = doc.focos.find((f) => f.id === id);
  if (!foco) throw new Error(`No existe el foco «${id}».`);
  return foco;
}

function exigirEntregable(doc, id) {
  const entregable = doc.entregables.find((e) => e.id === id);
  if (!entregable) throw new Error(`No existe el entregable «${id}».`);
  return entregable;
}

const conEntregable = (doc, id, cambio) => ({ ...doc, entregables: doc.entregables.map((e) => (e.id === id ? cambio(e) : e)) });

/** Agrega un foco al final de la lista, sin nada marcado. */
export function agregarFoco(doc, { id, nombre }) {
  if (typeof id !== 'string' || id === '') throw new Error('El foco necesita un id.');
  if (doc.focos.some((f) => f.id === id)) throw new Error(`Ya existe un foco con el id «${id}».`);
  return { ...doc, focos: [...doc.focos, { id, nombre: exigirNombre(doc.focos, nombre) }] };
}

/** Cambia el nombre de un foco. Como los entregables lo nombran por su id, lo marcado sigue en él. */
export function renombrarFoco(doc, id, nombre) {
  const foco = exigirFoco(doc, id);
  const limpio = exigirNombre(doc.focos, nombre, id);
  if (limpio === foco.nombre) return doc;
  return { ...doc, focos: doc.focos.map((f) => (f.id === id ? { ...f, nombre: limpio } : f)) };
}

/** Elimina un foco y lo quita de todo lo marcado en él. El único que queda no se elimina: siempre hay un foco. */
export function eliminarFoco(doc, id) {
  exigirFoco(doc, id);
  if (doc.focos.length === 1) throw new Error('No se puede eliminar el único foco: siempre hay uno.');
  return {
    ...doc,
    focos: doc.focos.filter((f) => f.id !== id),
    entregables: doc.entregables.map((e) => (e.focos.includes(id) ? { ...e, focos: e.focos.filter((f) => f !== id) } : e)),
  };
}

/** Mete un entregable, de cualquier nivel, en un foco. Si ya estaba, devuelve el mismo documento. */
export function marcar(doc, entregableId, focoId) {
  exigirFoco(doc, focoId);
  if (exigirEntregable(doc, entregableId).focos.includes(focoId)) return doc;
  return conEntregable(doc, entregableId, (e) => ({ ...e, focos: [...e.focos, focoId] }));
}

/** Saca un entregable de un foco. Si no estaba, devuelve el mismo documento. */
export function desmarcar(doc, entregableId, focoId) {
  if (!exigirEntregable(doc, entregableId).focos.includes(focoId)) return doc;
  return conEntregable(doc, entregableId, (e) => ({ ...e, focos: e.focos.filter((f) => f !== focoId) }));
}

/**
 * Saca de un foco a los entregables de `ids`, de una vez: un solo cambio, un
 * solo paso de deshacer. Los demás focos no se tocan. La página pasa lo
 * marcado a la vista, para no tocar lo privado oculto. Si ninguno estaba,
 * devuelve el mismo documento.
 */
export function quitarMarcas(doc, focoId, ids) {
  exigirFoco(doc, focoId);
  const quitar = new Set(ids);
  const toca = (e) => quitar.has(e.id) && e.focos.includes(focoId);
  if (!doc.entregables.some(toca)) return doc;
  return { ...doc, entregables: doc.entregables.map((e) => (toca(e) ? { ...e, focos: e.focos.filter((f) => f !== focoId) } : e)) };
}
