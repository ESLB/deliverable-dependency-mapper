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
//
// Cada foco ordena por prioridad lo marcado en él (`orden`: sus ids, del
// primero al último), y una misma tarea puede ir primera en un foco y cuarta en
// otro. Lo que está marcado lo dice el entregable (`focos`); el orden solo
// dice en qué lugar va cada uno, así que las dos cosas se mantienen juntas:
// lo que marca o desmarca toca las dos, y `alinearOrdenes` pone el orden al
// día cuando cambia la lista de entregables (al eliminar) o al leer un archivo
// (uno de antes del orden, o editado a mano). El orden solo informa: no cambia
// fechas, ni el Gantt, ni el árbol.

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

/** El orden de prioridad de un foco; un foco sin él (escrito a mano, o de antes del orden) no tiene ninguno. */
const ordenDe = (foco) => (Array.isArray(foco.orden) ? foco.orden : []);

/**
 * Los ids de la lista en el orden del árbol (en profundidad, como se lee un
 * esquema). Aguanta una lista a medio validar: lo que no cuelga de una raíz
 * (un padre que no existe, un ciclo) va al final, en el orden de la lista.
 */
function ordenDelArbol(lista) {
  const ids = new Set(lista.map((e) => e.id));
  const hijos = new Map();
  for (const e of lista) {
    const padre = ids.has(e.padre) && e.padre !== e.id ? e.padre : null;
    if (!hijos.has(padre)) hijos.set(padre, []);
    hijos.get(padre).push(e.id);
  }
  const salida = [];
  const vistos = new Set();
  const bajar = (id) => {
    for (const hijo of hijos.get(id) ?? []) {
      if (vistos.has(hijo)) continue;
      vistos.add(hijo);
      salida.push(hijo);
      bajar(hijo);
    }
  };
  bajar(null);
  for (const e of lista) if (!vistos.has(e.id)) salida.push(e.id);
  return salida;
}

/**
 * Pone el orden de prioridad de cada foco al día con lo marcado en él: quita
 * lo que ya no está marcado (o ya no existe) y lo repetido, y agrega al final,
 * en el orden del árbol, lo marcado que no estaba. Así un archivo sin orden
 * abre con el orden del árbol, y uno con el orden desalineado (editado a mano,
 * o guardado por una versión que no lo conocía) se arregla al leerlo.
 *
 * Aguanta un documento a medio validar (lo usa `normalizar`): lo que no tiene
 * la forma esperada se deja como está, para que lo diga la validación. Si nada
 * cambia, devuelve el mismo documento.
 */
export function alinearOrdenes(doc) {
  if (!Array.isArray(doc.focos) || !Array.isArray(doc.entregables)) return doc;
  const entregables = doc.entregables.filter((e) => e !== null && typeof e === 'object' && Array.isArray(e.focos));
  let arbol = null;
  let cambio = false;
  const focos = doc.focos.map((foco) => {
    if (foco === null || typeof foco !== 'object' || typeof foco.id !== 'string') return foco;
    const marcadosEnEl = new Set(entregables.filter((e) => e.focos.includes(foco.id)).map((e) => e.id));
    const orden = [...new Set(ordenDe(foco).filter((id) => marcadosEnEl.has(id)))];
    if (orden.length < marcadosEnEl.size) {
      arbol ??= ordenDelArbol(entregables);
      const yaEstan = new Set(orden);
      orden.push(...arbol.filter((id) => marcadosEnEl.has(id) && !yaEstan.has(id)));
    }
    const antes = foco.orden;
    if (Array.isArray(antes) && antes.length === orden.length && antes.every((id, i) => id === orden[i])) return foco;
    cambio = true;
    return { ...foco, orden };
  });
  return cambio ? { ...doc, focos } : doc;
}

/**
 * El documento con otra lista de entregables (la que devuelve un cambio de
 * arbol.js, como `eliminar`) y el orden de prioridad de cada foco al día: lo
 * eliminado sale de él y los que iban detrás suben. Todo cambio de la lista
 * pasa por aquí.
 */
export const conLista = (doc, lista) => (lista === doc.entregables ? doc : alinearOrdenes({ ...doc, entregables: lista }));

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

/** Cambia el orden de prioridad de un foco. */
const conOrden = (focos, id, cambio) => focos.map((f) => (f.id === id ? { ...f, orden: cambio(ordenDe(f)) } : f));

/** Agrega un foco al final de la lista, sin nada marcado. */
export function agregarFoco(doc, { id, nombre }) {
  if (typeof id !== 'string' || id === '') throw new Error('El foco necesita un id.');
  if (doc.focos.some((f) => f.id === id)) throw new Error(`Ya existe un foco con el id «${id}».`);
  return { ...doc, focos: [...doc.focos, { id, nombre: exigirNombre(doc.focos, nombre), orden: [] }] };
}

/** Cambia el nombre de un foco. Como los entregables lo nombran por su id, lo marcado sigue en él. */
export function renombrarFoco(doc, id, nombre) {
  const foco = exigirFoco(doc, id);
  const limpio = exigirNombre(doc.focos, nombre, id);
  if (limpio === foco.nombre) return doc;
  return { ...doc, focos: doc.focos.map((f) => (f.id === id ? { ...f, nombre: limpio } : f)) };
}

/**
 * Elimina un foco y lo quita de todo lo marcado en él; su orden de prioridad
 * se va con él, y el de los demás no cambia. El único que queda no se elimina:
 * siempre hay un foco.
 */
export function eliminarFoco(doc, id) {
  exigirFoco(doc, id);
  if (doc.focos.length === 1) throw new Error('No se puede eliminar el único foco: siempre hay uno.');
  return {
    ...doc,
    focos: doc.focos.filter((f) => f.id !== id),
    entregables: doc.entregables.map((e) => (e.focos.includes(id) ? { ...e, focos: e.focos.filter((f) => f !== id) } : e)),
  };
}

/** Mete un entregable, de cualquier nivel, en un foco, el último en su orden de prioridad. Si ya estaba, devuelve el mismo documento. */
export function marcar(doc, entregableId, focoId) {
  exigirFoco(doc, focoId);
  if (exigirEntregable(doc, entregableId).focos.includes(focoId)) return doc;
  const marcado = conEntregable(doc, entregableId, (e) => ({ ...e, focos: [...e.focos, focoId] }));
  return { ...marcado, focos: conOrden(doc.focos, focoId, (orden) => [...orden.filter((id) => id !== entregableId), entregableId]) };
}

/** Saca un entregable de un foco; los que iban detrás suben un lugar. Si no estaba, devuelve el mismo documento. */
export function desmarcar(doc, entregableId, focoId) {
  if (!exigirEntregable(doc, entregableId).focos.includes(focoId)) return doc;
  const desmarcado = conEntregable(doc, entregableId, (e) => ({ ...e, focos: e.focos.filter((f) => f !== focoId) }));
  return { ...desmarcado, focos: conOrden(doc.focos, focoId, (orden) => orden.filter((id) => id !== entregableId)) };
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
  return {
    ...doc,
    focos: conOrden(doc.focos, focoId, (orden) => orden.filter((id) => !quitar.has(id))),
    entregables: doc.entregables.map((e) => (toca(e) ? { ...e, focos: e.focos.filter((f) => f !== focoId) } : e)),
  };
}

// ---------------------------------------------------------------------------
// Orden de prioridad
// ---------------------------------------------------------------------------

/**
 * Lo marcado en el foco que está en el índice, en su orden de prioridad: el
 * primero es el n.º 1. Recibe el índice del documento a la vista, así que lo
 * privado oculto no está y los números siguen sin huecos. Si el orden guardado
 * no cuadrara con las marcas, mandan las marcas: lo que falte en él va al
 * final, en el orden del índice (el del árbol).
 * @param {{id: string, orden?: string[]}} foco
 * @param {ReturnType<import('./arbol.js').indexar>} indice
 * @returns {string[]}
 */
export function ordenDelFoco(foco, indice) {
  const estaMarcado = (id) => indice.porId.get(id)?.focos.includes(foco.id) === true;
  const enOrden = [...new Set(ordenDe(foco).filter(estaMarcado))];
  const yaEstan = new Set(enOrden);
  for (const e of indice.porId.values()) if (!yaEstan.has(e.id) && e.focos.includes(foco.id)) enOrden.push(e.id);
  return enOrden;
}

/**
 * Sube (`delta` -1) o baja (+1) un entregable en el orden de prioridad de un
 * foco. Solo cambia el orden: ni las marcas ni el árbol.
 *
 * `ocultos`: los ids que no se ven (lo privado oculto). Pasa de largo a los
 * ocultos y queda al otro lado del primero que sí se ve, como `mover` entre
 * hermanos. Si en ese sentido no hay ninguno a la vista, devuelve el mismo documento.
 */
export function moverEnElOrden(doc, focoId, entregableId, delta, ocultos = new Set()) {
  const orden = ordenDe(exigirFoco(doc, focoId));
  const desde = orden.indexOf(entregableId);
  if (desde === -1) throw new Error('No está marcado en ese foco.');
  let hasta = desde + delta;
  while (hasta >= 0 && hasta < orden.length && ocultos.has(orden[hasta])) hasta += delta;
  if (hasta < 0 || hasta >= orden.length) return doc;
  // Sin él en la lista, el sitio de `hasta` es justo antes (al subir) o justo después (al bajar) del vecino.
  const nuevo = orden.filter((id) => id !== entregableId);
  nuevo.splice(hasta, 0, entregableId);
  return { ...doc, focos: conOrden(doc.focos, focoId, () => nuevo) };
}
