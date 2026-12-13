// Personas y sus asignaciones. Módulo puro: ninguna función modifica lo que
// recibe; los cambios devuelven un documento nuevo y lanzan Error (con mensaje
// para mostrar) si no se pueden hacer.
//
// Las personas viven en una lista propia del documento y los entregables las
// nombran por su id. Por eso cambiar un nombre lo cambia en todas partes, y
// eliminar a una persona la quita de todo lo que tenía asignado.

import { agregarRango, quitarRango } from './calendario.js';
import { normalizarTexto } from './texto.js';

const limpiar = (nombre) => (typeof nombre === 'string' ? nombre.trim().replace(/\s+/g, ' ') : '');

/** El nombre ya limpio. No puede estar vacío ni repetir el de otra persona (sin fijarse en mayúsculas ni tildes). */
function exigirNombre(personas, nombre, salvoId = null) {
  const limpio = limpiar(nombre);
  if (limpio === '') throw new Error('La persona necesita un nombre.');
  const clave = normalizarTexto(limpio);
  if (personas.some((p) => p.id !== salvoId && normalizarTexto(p.nombre) === clave)) {
    throw new Error(`Ya hay una persona llamada «${limpio}».`);
  }
  return limpio;
}

function exigirPersona(doc, id) {
  const persona = doc.personas.find((p) => p.id === id);
  if (!persona) throw new Error(`No existe la persona «${id}».`);
  return persona;
}

function exigirEntregable(doc, id) {
  const entregable = doc.entregables.find((e) => e.id === id);
  if (!entregable) throw new Error(`No existe el entregable «${id}».`);
  return entregable;
}

const conEntregable = (doc, id, cambio) => ({ ...doc, entregables: doc.entregables.map((e) => (e.id === id ? cambio(e) : e)) });

/** Agrega una persona al final de la lista. */
export function agregarPersona(doc, { id, nombre }) {
  if (typeof id !== 'string' || id === '') throw new Error('La persona necesita un id.');
  if (doc.personas.some((p) => p.id === id)) throw new Error(`Ya existe una persona con el id «${id}».`);
  return { ...doc, personas: [...doc.personas, { id, nombre: exigirNombre(doc.personas, nombre), libres: [] }] };
}

/** Cambia el nombre de una persona. Como los entregables la nombran por su id, cambia en todos a la vez. */
export function renombrarPersona(doc, id, nombre) {
  const persona = exigirPersona(doc, id);
  const limpio = exigirNombre(doc.personas, nombre, id);
  if (limpio === persona.nombre) return doc;
  return { ...doc, personas: doc.personas.map((p) => (p.id === id ? { ...p, nombre: limpio } : p)) };
}

/** Elimina a una persona y la quita de todos los entregables que la tenían asignada. */
export function eliminarPersona(doc, id) {
  exigirPersona(doc, id);
  return {
    ...doc,
    personas: doc.personas.filter((p) => p.id !== id),
    entregables: doc.entregables.map((e) => (e.asignados.includes(id) ? { ...e, asignados: e.asignados.filter((a) => a !== id) } : e)),
  };
}

/**
 * Anota un rango de días libres de una persona (ver calendario.js): en ellos
 * no avanza lo que tiene asignado en el Gantt. La lista queda ordenada por
 * `desde`. Rechaza un rango inválido y uno igual a otro ya anotado.
 * @param {{desde: string, hasta?: string, parte?: 'dia'|'manana'|'tarde'}} rango sin `hasta`, un solo día; sin `parte`, el día entero
 */
export function agregarDiaLibre(doc, personaId, rango) {
  const persona = exigirPersona(doc, personaId);
  const libres = agregarRango(persona.libres ?? [], rango, `ese día libre de «${persona.nombre}»`);
  return { ...doc, personas: doc.personas.map((p) => (p.id === personaId ? { ...p, libres } : p)) };
}

/** Quita un rango de días libres de una persona. Si no lo tenía, devuelve el mismo documento. */
export function quitarDiaLibre(doc, personaId, rango) {
  const persona = exigirPersona(doc, personaId);
  const libres = persona.libres ?? [];
  const quedan = quitarRango(libres, rango);
  if (quedan === libres) return doc;
  return { ...doc, personas: doc.personas.map((p) => (p.id === personaId ? { ...p, libres: quedan } : p)) };
}

/** Asigna una persona a un entregable, sea hoja o rama. */
export function asignar(doc, entregableId, personaId) {
  exigirPersona(doc, personaId);
  if (exigirEntregable(doc, entregableId).asignados.includes(personaId)) return doc;
  return conEntregable(doc, entregableId, (e) => ({ ...e, asignados: [...e.asignados, personaId] }));
}

export function desasignar(doc, entregableId, personaId) {
  if (!exigirEntregable(doc, entregableId).asignados.includes(personaId)) return doc;
  return conEntregable(doc, entregableId, (e) => ({ ...e, asignados: e.asignados.filter((a) => a !== personaId) }));
}

/** Copia de la lista en orden alfabético, sin fijarse en mayúsculas ni tildes. */
export function ordenarPersonas(personas) {
  return [...personas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
}

/**
 * Lo que tiene asignado cada persona.
 *
 * - `asignaciones`: en cuántos entregables está, pendientes o no, hojas o ramas.
 * - `hojas`, `dias`, `sinEstimar`: sus hojas pendientes y el esfuerzo que suman.
 *   Una hoja con varias personas cuenta entera para cada una. Estar en una rama
 *   no suma días: las asignaciones no se heredan hacia abajo.
 *
 * @param {{personas: {id: string}[], entregables: object[]}} doc
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {Map<string, {asignaciones: number, hojas: number, dias: number, sinEstimar: number}>}
 */
export function cargaPorPersona(doc, derivados) {
  const carga = new Map(doc.personas.map((p) => [p.id, { asignaciones: 0, hojas: 0, dias: 0, sinEstimar: 0 }]));
  for (const e of doc.entregables) {
    const info = derivados.porId.get(e.id);
    for (const id of e.asignados) {
      const suya = carga.get(id);
      if (!suya) continue;
      suya.asignaciones += 1;
      if (!info.esHoja || !info.pendiente) continue;
      suya.hojas += 1;
      if (e.dias === null) suya.sinEstimar += 1;
      else suya.dias += e.dias;
    }
  }
  return carga;
}

/**
 * Personas que están en dos o más trabajos que la duración da por
 * superpuestos (ver `enParalelo` en sumas.js). La duración no mira a las
 * personas, así que esto solo sirve para avisar: una persona no hace dos cosas
 * a la vez.
 *
 * Cada solape se anota una sola vez, en la rama más baja que reúne a los
 * trabajos: aquella en la que cuelgan de hijos distintos.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {Map<string, {persona: string, entregables: string[]}[]>}
 * Por cada rama con solapes, la persona y los trabajos paralelizables en los que está.
 */
export function solapesDePersonas(derivados) {
  const { indice, porId } = derivados;
  const solapes = new Map();

  /** @returns {{personas: Set<string>, trabajos: {id: string, personas: Set<string>}[]}} las personas de lo pendiente y los trabajos que cuentan enteros como paralelizables */
  const bajar = (id) => {
    const info = porId.get(id);
    const deHijos = indice.hijos.get(id).map(bajar);
    if (!info.pendiente) return { personas: new Set(), trabajos: [] };
    const personas = new Set([...indice.porId.get(id).asignados, ...deHijos.flatMap((hijo) => [...hijo.personas])]);

    const enCuantosHijos = new Map();
    for (const hijo of deHijos) {
      for (const persona of new Set(hijo.trabajos.flatMap((trabajo) => [...trabajo.personas]))) {
        enCuantosHijos.set(persona, (enCuantosHijos.get(persona) ?? 0) + 1);
      }
    }
    const trabajos = deHijos.flatMap((hijo) => hijo.trabajos);
    const repetidas = [...enCuantosHijos].filter(([, hijos]) => hijos > 1).map(([persona]) => persona);
    if (repetidas.length > 0) {
      solapes.set(id, repetidas.map((persona) => ({ persona, entregables: trabajos.filter((trabajo) => trabajo.personas.has(persona)).map((trabajo) => trabajo.id) })));
    }
    return { personas, trabajos: info.enParalelo ? [{ id, personas }] : trabajos };
  };
  for (const raiz of indice.hijos.get(null)) bajar(raiz);
  return solapes;
}
