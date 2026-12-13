// Lo que falta para terminar un entregable contando sus dependencias: todo lo
// necesario, sumado, y la cadena más larga. Módulo puro.

import { descendientes } from './arbol.js';

/** Dependencias pendientes de las que espera un entregable: las propias y las de sus ancestros. `info`: el suyo en `derivados.porId`. */
export const esperaA = (info) => [...new Set([...info.bloqueoHeredado, ...info.bloqueadoPor])];

/**
 * Prepara el cálculo de la cadena más larga (ver `caminoHasta`) para pedirla
 * de muchos entregables sin repetir cuentas.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {(id: string) => {dias: number, sinEstimar: number, pasos: string[]}}
 */
export function calculadorDeCadenas(derivados) {
  const { indice, porId } = derivados;
  const VACIA = { dias: 0, sinEstimar: 0, pasos: [] };
  // Gana la de más días; a igualdad, la que tiene más hojas sin estimar y luego la de más pasos.
  const laMasLarga = (a, b) => ((b.dias - a.dias || b.sinEstimar - a.sinEstimar || b.pasos.length - a.pasos.length) > 0 ? b : a);

  const calculadas = new Map();
  const cadenaHasta = (actual) => {
    if (calculadas.has(actual)) return calculadas.get(actual);
    // La validación no admite bloqueos circulares; si llegara uno, esto evita un bucle sin fin.
    calculadas.set(actual, VACIA);
    const info = porId.get(actual);
    let cadena = VACIA;
    if (info.pendiente) {
      const antes = esperaA(info).map(cadenaHasta).reduce(laMasLarga, VACIA);
      if (info.esHoja) {
        const { dias } = indice.porId.get(actual);
        cadena = {
          dias: antes.dias + (dias ?? 0),
          sinEstimar: antes.sinEstimar + (dias === null ? 1 : 0),
          pasos: [...antes.pasos, actual],
        };
      } else {
        // Los hijos ya heredan lo que espera la rama; `antes` cubre a la rama sin hijos pendientes.
        cadena = indice.hijos.get(actual).map(cadenaHasta).reduce(laMasLarga, antes);
      }
    }
    calculadas.set(actual, cadena);
    return cadena;
  };
  return cadenaHasta;
}

/**
 * Todo lo pendiente que hace falta para terminar `id`: él mismo, lo pendiente
 * que cuelga de él y, en cadena, todo lo que esperan ellos y sus ancestros (si
 * lo que se espera es una rama, también lo pendiente que cuelga de ella). Lo
 * hecho y lo despriorizado no hace falta: no entra, ni lo que cuelga de ello.
 * Es la regla de `caminoHasta`, y la usa también el foco para traer lo que
 * bloquea a lo marcado (ver `dependenciasDelFoco` en filtros.js).
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {string} id
 * @returns {Set<string>} vacío si `id` no está pendiente
 */
export function pendientesNecesarios(derivados, id) {
  const { indice, porId } = derivados;
  const necesarios = new Set();
  const vistos = new Set();
  const reunir = (actual) => {
    if (vistos.has(actual)) return;
    vistos.add(actual);
    const info = porId.get(actual);
    if (!info.pendiente) return;
    necesarios.add(actual);
    for (const dependencia of esperaA(info)) reunir(dependencia);
    for (const hijo of indice.hijos.get(actual)) reunir(hijo);
  };
  reunir(id);
  return necesarios;
}

/**
 * Calcula el camino que queda hasta terminar `id`.
 *
 * Qué hace falta para terminar un entregable:
 * - una hoja: que estén hechas sus dependencias y las de sus ancestros, y ella misma;
 * - una rama: lo mismo, y todas sus hojas pendientes.
 * Lo que ya está hecho o está despriorizado no cuenta.
 *
 * `todo` suma el esfuerzo de todas las hojas pendientes necesarias, cada una
 * una sola vez. Es lo que falta si el trabajo se hace de uno en uno.
 *
 * `cadena` es la secuencia de hojas más larga en la que cada una espera a la
 * anterior. Es lo mínimo que falta aunque todo lo demás se haga en paralelo.
 *
 * Los dos son un mínimo si hay hojas sin estimar (cuentan 0 días) o ramas con
 * el desglose incompleto.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {string} id
 * @returns {{
 *   todo: {dias: number, hojas: number, sinEstimar: number, incompletas: number, ajenas: number},
 *   cadena: {dias: number, sinEstimar: number, pasos: string[]},
 * }}
 * `todo.ajenas`: cuántas de las hojas necesarias están fuera de `id` y de lo
 * que cuelga de él. `cadena.pasos`: ids de las hojas, en el orden en que se hacen.
 */
export function caminoHasta(derivados, id) {
  const { indice, porId } = derivados;
  const diasDe = (hoja) => indice.porId.get(hoja).dias;

  // --- Todo lo necesario ---------------------------------------------------

  const hojas = new Set();
  const ramasIncompletas = new Set();
  for (const necesario of pendientesNecesarios(derivados, id)) {
    if (porId.get(necesario).esHoja) hojas.add(necesario);
    else if (indice.porId.get(necesario).desgloseIncompleto) ramasIncompletas.add(necesario);
  }

  const propias = new Set([id, ...descendientes(indice, id)]);
  const todo = { dias: 0, hojas: hojas.size, sinEstimar: 0, incompletas: ramasIncompletas.size, ajenas: 0 };
  for (const hoja of hojas) {
    if (diasDe(hoja) === null) todo.sinEstimar += 1;
    else todo.dias += diasDe(hoja);
    if (!propias.has(hoja)) todo.ajenas += 1;
  }

  return { todo, cadena: calculadorDeCadenas(derivados)(id) };
}
