// Si lo pendiente llega a su fecha tentativa: lo que necesita contra los días
// hábiles que quedan, sin contar los feriados. Módulo puro.

import { habilesEntre } from './calendario.js';
import { calculadorDeCadenas } from './camino.js';

/** Con menos días hábiles de margen que estos, el plazo se da por justo. */
export const HOLGURA_JUSTA = 1;

/**
 * El plazo de cada entregable pendiente que tiene fecha tentativa.
 *
 * `necesita` son los días hábiles que hacen falta para terminarlo: su duración
 * (ver reglas.js) o, si es más larga, la cadena de lo que tiene que esperar
 * (ver `caminoHasta`). Es lo mínimo: no sabe cuándo se empieza ni si las
 * personas están libres.
 *
 * `habiles` son los días hábiles de ahora a la fecha quitando los feriados del
 * calendario (ver calendario.js). Los días libres de las personas no se quitan:
 * «necesita» tampoco mira a las personas.
 *
 * `estado`, en este orden:
 * - 'vencida': la fecha ya pasó.
 * - 'no-llega': necesita más de lo que queda.
 * - 'por-definir': cabe, pero le faltan hojas por definir, así que no se sabe.
 * - 'justo': cabe con menos de `HOLGURA_JUSTA` de margen.
 * - 'llega'.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {string} ahora un momento como los que da `momentoLocal`
 * @param {ReturnType<import('./calendario.js').calendarioDe>|null} [calendario] el del documento; sin él, no hay feriados
 * @returns {Map<string, {
 *   estado: 'vencida'|'no-llega'|'por-definir'|'justo'|'llega',
 *   habiles: number, necesita: number, holgura: number, esMinimo: boolean, porEspera: boolean,
 * }>}
 * `habiles`: días hábiles de ahora a la fecha. `holgura`: `habiles - necesita`.
 * `esMinimo`: `necesita` no cuenta hojas sin definir o ramas incompletas.
 * `porEspera`: `necesita` sale de la cadena de dependencias, no de su duración.
 */
export function plazosDe(derivados, ahora, calendario = null) {
  const { indice, porId } = derivados;
  const cadenaHasta = calculadorDeCadenas(derivados);
  const plazos = new Map();
  for (const [id, info] of porId) {
    const fecha = indice.porId.get(id).fechaTentativa;
    if (!info.pendiente || !fecha) continue;
    const cadena = cadenaHasta(id);
    const necesita = Math.max(info.duracion.dias, cadena.dias);
    const habiles = habilesEntre(ahora, fecha, { calendario });
    const holgura = Math.round((habiles - necesita) * 100) / 100;
    const esMinimo = info.suma.noDefinidas > 0 || info.suma.incompletas > 0 || cadena.sinEstimar > 0;

    let estado = 'llega';
    if (fecha < ahora) estado = 'vencida';
    else if (holgura < 0) estado = 'no-llega';
    else if (esMinimo) estado = 'por-definir';
    else if (holgura < HOLGURA_JUSTA) estado = 'justo';

    plazos.set(id, { estado, habiles, necesita, holgura, esMinimo, porEspera: cadena.dias > info.duracion.dias });
  }
  return plazos;
}
