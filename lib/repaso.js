// El repaso: poner al día cuánto le falta a cada hoja y anotar una foto de los
// totales para comparar con la siguiente vez. Módulo puro: ninguna función
// modifica lo que recibe ni mira el reloj; el momento llega como `ahora`, un
// texto como los que da `momentoLocal`.
//
// En el documento se guarda poco, y perderlo solo quita la comparación con el pasado:
// - `repasos`: una línea de totales por repaso anotado, del más antiguo al más nuevo.
// - `fotoDeRepaso`: los días que le faltaban a cada hoja pendiente en el último
//   repaso. Solo la del último; cada repaso la reemplaza.

import { actualizar, esHoja, indexar } from './arbol.js';
import { estimacionAlCambiarDias } from './reglas.js';
import { derivar } from './sumas.js';

/** Cuántos repasos se conservan. Al pasar de aquí se van los más antiguos. */
export const MAXIMO_DE_REPASOS = 250;

const redondear = (dias) => Math.round(dias * 100) / 100;

/**
 * Cambia los días de un entregable.
 *
 * En una hoja son los días que le faltan: el cambio la deja revisada en
 * `ahora` y, la primera vez, fija su estimación inicial (ver
 * `estimacionAlCambiarDias`). En una rama son solo un objetivo.
 */
export function anotarDias(lista, id, dias, ahora) {
  const indice = indexar(lista);
  const anterior = indice.porId.get(id);
  if (!anterior || !esHoja(indice, id)) return actualizar(lista, id, { dias });
  if (anterior.dias === dias) return lista;
  return actualizar(lista, id, { dias, estimacionInicial: estimacionAlCambiarDias(anterior, dias), revisadoEl: ahora });
}

/** Deja una hoja como revisada en `ahora` sin cambiar lo que le falta: sigue igual. */
export function darPorRevisado(lista, id, ahora) {
  return actualizar(lista, id, { revisadoEl: ahora });
}

/**
 * Las hojas que entran en un repaso: las pendientes. Primero las que tienen
 * fecha tentativa, de la más cercana a la más lejana; después las que no
 * tienen. A igualdad, en el orden del árbol.
 *
 * @param {ReturnType<typeof derivar>} derivados
 * @returns {string[]}
 */
export function hojasPorRepasar(derivados) {
  const { indice, porId } = derivados;
  const SIN_FECHA = '9999';
  const fecha = (id) => indice.porId.get(id).fechaTentativa ?? SIN_FECHA;
  // La ordenación es estable: a igualdad de fecha se conserva el orden del árbol.
  return [...porId.keys()]
    .filter((id) => porId.get(id).esHoja && porId.get(id).pendiente)
    .sort((a, b) => (fecha(a) < fecha(b) ? -1 : fecha(a) > fecha(b) ? 1 : 0));
}

/** Los días que le faltan a cada hoja pendiente: id → días, o null si no está definida. */
function hojasPendientes(derivados) {
  const { indice, porId } = derivados;
  const hojas = {};
  for (const [id, info] of porId) if (info.esHoja && info.pendiente) hojas[id] = indice.porId.get(id).dias;
  return hojas;
}

/**
 * Por qué cambiaron los días que faltan desde la foto del último repaso.
 *
 * - `avance`: lo que bajó. Hojas que se hicieron y hojas a las que ahora les falta menos.
 * - `reestimacion`: hojas a las que ahora les falta más, y hojas que pasaron de
 *   no estar definidas a estarlo (o al revés, en negativo).
 * - `alcance`: lo que entró menos lo que salió. Entran las hojas nuevas o
 *   reabiertas; salen las eliminadas, las despriorizadas y las que se
 *   desglosaron en hijos, cuyos días entran por sus hijos.
 *
 * Una bajada siempre cuenta como avance: no se sabe si fue trabajo o una
 * estimación corregida. Se cumple que
 * `faltanAhora - faltanEnLaFoto = reestimacion + alcance - avance`.
 *
 * @param {{hojas: Record<string, number|null>}} foto
 * @param {ReturnType<typeof derivar>} derivados
 * @returns {{avance: number, reestimacion: number, alcance: number}}
 */
export function cambiosDesde(foto, derivados) {
  const { porId } = derivados;
  const ahora = hojasPendientes(derivados);
  let avance = 0;
  let reestimacion = 0;
  let alcance = 0;

  for (const [id, antes] of Object.entries(foto.hojas)) {
    const info = porId.get(id);
    if (id in ahora) {
      const hoy = ahora[id];
      if (antes === null || hoy === null) reestimacion += (hoy ?? 0) - (antes ?? 0);
      else if (hoy < antes) avance += antes - hoy;
      else reestimacion += hoy - antes;
    } else if (info?.hecho) {
      avance += antes ?? 0;
    } else {
      alcance -= antes ?? 0;
    }
  }
  for (const [id, hoy] of Object.entries(ahora)) {
    if (!(id in foto.hojas)) alcance += hoy ?? 0;
  }
  return { avance: redondear(avance), reestimacion: redondear(reestimacion), alcance: redondear(alcance) };
}

/**
 * La línea de totales de un repaso hecho ahora. `avance`, `reestimacion` y
 * `alcance` comparan con la foto del repaso anterior; son null si no la hay.
 *
 * @param {{entregables: object[], fotoDeRepaso: object|null}} doc
 * @param {string} ahora
 * @param {ReturnType<typeof derivar>} [derivados] los de `doc.entregables`, si ya están calculados
 * @returns {{fecha: string, faltan: number, sinDefinir: number, hechos: number, despriorizados: number,
 *   avance: number|null, reestimacion: number|null, alcance: number|null}}
 */
export function lineaDeRepaso(doc, ahora, derivados = derivar(doc.entregables)) {
  const { total } = derivados.resumen;
  const cambios = doc.fotoDeRepaso ? cambiosDesde(doc.fotoDeRepaso, derivados) : { avance: null, reestimacion: null, alcance: null };
  return {
    fecha: ahora,
    faltan: redondear(total.confirmados),
    sinDefinir: total.noDefinidas,
    hechos: redondear(total.hechos),
    despriorizados: redondear(total.despriorizados),
    ...cambios,
  };
}

/** Anota un repaso: agrega su línea de totales al historial y reemplaza la foto por la de ahora. */
export function anotarRepaso(doc, ahora) {
  const derivados = derivar(doc.entregables);
  const repasos = [...(doc.repasos ?? []), lineaDeRepaso(doc, ahora, derivados)].slice(-MAXIMO_DE_REPASOS);
  return { ...doc, repasos, fotoDeRepaso: { fecha: ahora, hojas: hojasPendientes(derivados) } };
}
