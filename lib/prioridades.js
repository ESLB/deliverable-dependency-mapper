// Las prioridades de un foco: lo marcado en él, en su orden de prioridad, con
// lo que necesita antes y lo que incluye, y lo mismo en Markdown para
// copiarlo. Módulo puro: el diálogo de prioridades solo pinta lo que sale de aquí.
//
// Cada línea dice el nombre, los responsables y la fecha tentativa. La fecha
// se escribe como en «Copiar resumen» (`formatoFecha`, con el año solo si no es
// el actual); los responsables son las personas asignadas al propio
// entregable, no las de lo que cuelga de él.

import { descendientes, rutaDe } from './arbol.js';
import { esperaA, pendientesNecesarios } from './camino.js';
import { formatoFecha } from './fechas.js';
import { ordenDelFoco } from './focos.js';
import { escapar } from './markdown.js';

const nombreDe = (entregable) => entregable.nombre.trim() || '(sin nombre)';

/**
 * @typedef {{id: string, nombre: string, responsables: string[], fecha: string|null}} Linea
 * `fecha`: la tentativa, escrita como en «Copiar resumen», o null si no tiene.
 *
 * @typedef {Linea & {nivel: number}} LineaIncluida
 * `nivel`: 0 para un hijo del enfocado, 1 para un nieto, etc.
 *
 * @typedef {Linea & {
 *   numero: number,
 *   ruta: string[],
 *   situacion: 'pendiente'|'hecho'|'despriorizado',
 *   necesitaAntes: Linea[],
 *   incluye: LineaIncluida[],
 * }} Prioridad
 * `ruta`: los nombres de sus ancestros, de la raíz al padre (vacía en una
 * raíz), para que un nombre como «Pruebas» se entienda. Solo la lleva el
 * enfocado: las líneas de lo que necesita antes y de lo que incluye, no.
 */

/**
 * Lo marcado en el foco, en su orden de prioridad (ver `ordenDelFoco`), con
 * la ruta de la que cuelga y:
 *
 * - `necesitaAntes`: lo pendiente que tiene que estar antes para poder
 *   terminarlo, en cadena (la regla de `pendientesNecesarios`: sus
 *   dependencias, las de sus ancestros y las de lo que cuelga de él, y lo
 *   pendiente que cuelga de una dependencia que es una rama), sin él ni lo que
 *   cuelga de él. Va en el orden en que hay que hacerlo: cada cosa después de
 *   lo que espera y una rama después de lo que cuelga de ella; a igualdad, en
 *   el orden del árbol. Si dos enfocados necesitan lo mismo, sale en los dos.
 * - `incluye`: lo pendiente que cuelga de él, en el orden del árbol, con su nivel.
 *
 * Lo hecho y lo despriorizado no necesita nada ni incluye nada pendiente.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados los del documento
 * a la vista: lo privado oculto no sale, tampoco en las rutas (lo privado es
 * una raíz entera, así que lo que se ve no cuelga de nada oculto)
 * @param {{id: string, orden?: string[]}} foco
 * @param {{nombresDePersonas: Map<string, string>, ahora: string}} opciones
 * `nombresDePersonas`: id → nombre. `ahora`: un momento como los de
 * `momentoLocal`; de él sale el año actual.
 * @returns {Prioridad[]}
 */
export function prioridadesDelFoco(derivados, foco, { nombresDePersonas, ahora }) {
  const { indice, porId } = derivados;
  const anioActual = Number(ahora.slice(0, 4));
  const lugar = new Map([...porId.keys()].map((id, i) => [id, i]));
  const porLugar = (a, b) => lugar.get(a) - lugar.get(b);

  const linea = (id) => {
    const e = indice.porId.get(id);
    return {
      id,
      nombre: nombreDe(e),
      responsables: e.asignados.map((persona) => nombresDePersonas.get(persona) ?? persona),
      fecha: e.fechaTentativa ? formatoFecha(e.fechaTentativa, anioActual) : null,
    };
  };

  /** Lo que necesita antes, cada cosa detrás de lo que espera (un recorrido en profundidad que deja lo previo primero). */
  const necesitaAntes = (id) => {
    const propios = new Set([id, ...descendientes(indice, id)]);
    const antes = new Set([...pendientesNecesarios(derivados, id)].filter((otro) => !propios.has(otro)));
    const previos = (otro) => [...esperaA(porId.get(otro)), ...indice.hijos.get(otro)].filter((previo) => antes.has(previo)).sort(porLugar);
    const ordenados = [];
    const vistos = new Set();
    const visitar = (otro) => {
      // La validación no admite bloqueos circulares; si llegara uno, esto evita un bucle sin fin.
      if (vistos.has(otro)) return;
      vistos.add(otro);
      for (const previo of previos(otro)) visitar(previo);
      ordenados.push(otro);
    };
    for (const otro of [...antes].sort(porLugar)) visitar(otro);
    return ordenados.map(linea);
  };

  const incluye = (id) => {
    const nivelDelEnfocado = porId.get(id).profundidad;
    return descendientes(indice, id)
      .filter((otro) => porId.get(otro).pendiente)
      .map((otro) => ({ ...linea(otro), nivel: porId.get(otro).profundidad - nivelDelEnfocado - 1 }));
  };

  return ordenDelFoco(foco, indice).map((id, i) => {
    const info = porId.get(id);
    return {
      ...linea(id),
      numero: i + 1,
      ruta: rutaDe(indice, id),
      situacion: info.despriorizado ? 'despriorizado' : info.hecho ? 'hecho' : 'pendiente',
      necesitaAntes: info.pendiente ? necesitaAntes(id) : [],
      incluye: info.pendiente ? incluye(id) : [],
    };
  });
}

/**
 * Lo que se dice de un enfocado debajo de su nombre: "Ana, Luis · 20 dic 6pm",
 * con «hecho» o «despriorizado» al final si ya no está pendiente. '' si no hay nada que decir.
 * @param {Prioridad} prioridad
 */
export function datosDeLaPrioridad(prioridad) {
  return [prioridad.responsables.join(', '), prioridad.fecha, prioridad.situacion !== 'pendiente' && prioridad.situacion].filter(Boolean).join(' · ');
}

/** "Sistema nuevo › Fase 2": la ruta del enfocado en una línea; '' en una raíz. */
export const textoDeRuta = (prioridad) => prioridad.ruta.join(' › ');

/** "Elegir servidor — Ana, Luis — 15 dic 6pm": una línea de lo que necesita antes o de lo que incluye, con lo que tenga. */
export function textoDeLinea(linea) {
  return [linea.nombre, linea.responsables.join(', '), linea.fecha].filter(Boolean).join(' — ');
}

/**
 * Las prioridades en Markdown, para pegarlas fuera: un título con el foco, y
 * por cada enfocado su número y nombre, su ruta en cursiva (si no es una
 * raíz), sus datos y, si tiene algo, «Necesita
 * antes» (una lista numerada, en el orden en que hay que hacerlo) e «Incluye»
 * (viñetas sangradas por nivel). Lo mismo que enseña el diálogo.
 * @param {string} nombreDelFoco
 * @param {Prioridad[]} prioridades las de `prioridadesDelFoco`
 * @returns {string}
 */
export function prioridadesEnMarkdown(nombreDelFoco, prioridades) {
  const enLinea = (linea) => escapar(textoDeLinea(linea));
  const lineas = [`# Foco: ${escapar(nombreDelFoco)}`];
  if (prioridades.length === 0) lineas.push('', 'Sin nada marcado.');
  for (const prioridad of prioridades) {
    lineas.push('', `## ${prioridad.numero}. ${escapar(prioridad.nombre)}`);
    const ruta = textoDeRuta(prioridad);
    const datos = datosDeLaPrioridad(prioridad);
    // La ruta y los datos van en líneas seguidas, que Markdown juntaría en una:
    // dos espacios al final de la ruta son un salto de línea, y en texto llano no se ven.
    if (ruta) lineas.push(`*${escapar(ruta)}*${datos ? '  ' : ''}`);
    if (datos) lineas.push(escapar(datos));
    if (prioridad.necesitaAntes.length > 0) {
      lineas.push('', '**Necesita antes**', ...prioridad.necesitaAntes.map((linea, i) => `${i + 1}. ${enLinea(linea)}`));
    }
    if (prioridad.incluye.length > 0) {
      lineas.push('', '**Incluye**', ...prioridad.incluye.map((linea) => `${'  '.repeat(linea.nivel)}- ${enLinea(linea)}`));
    }
  }
  return `${lineas.join('\n')}\n`;
}
