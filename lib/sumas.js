// Todo lo que se calcula a partir de la lista y no se guarda: criticidad
// efectiva, situación (hecho, despriorizado o pendiente), bloqueos, sumas y
// duración por rama, y resumen general. Módulo puro.

import { descendientes, indexar } from './arbol.js';
import { SIN_DURACION, aporteDeRama, criticidadEfectiva, duracionDeHoja, duracionDeRama, estimacionDe, situacionDe } from './reglas.js';

const sumaVacia = () => ({ confirmados: 0, noDefinidas: 0, incompletas: 0, hechos: 0, despriorizados: 0 });

function acumular(destino, origen) {
  destino.confirmados += origen.confirmados;
  destino.noDefinidas += origen.noDefinidas;
  destino.incompletas += origen.incompletas;
  destino.hechos += origen.hechos;
  destino.despriorizados += origen.despriorizados;
}

/**
 * Calcula los datos derivados de cada entregable.
 *
 * Qué entra en la suma de una rama (y de una raíz):
 * - `confirmados`: días que les faltan a sus hojas pendientes.
 * - `noDefinidas`: cuántas hojas pendientes no tienen días. No suman.
 * - `incompletas`: cuántas ramas pendientes tienen el desglose incompleto, contándose a sí misma.
 * - `hechos`: lo que se estimó al principio para sus hojas ya hechas (ver
 *   `estimacionDe`). Es informativo; no entra en lo pendiente.
 * - `despriorizados`: días que les faltaban a sus hojas despriorizadas. También informativo.
 * Los días de un entregable con hijos son un objetivo y nunca se suman.
 *
 * Duración: lo que tarda lo pendiente contando que hay trabajo que se hace a
 * la vez (ver las reglas en reglas.js). `duracion.dias` es `enFila + enParalelo`.
 * Es un mínimo mientras la suma tenga hojas no definidas o ramas incompletas.
 * `enParalelo` dice si el entregable cuenta entero como paralelizable: está
 * marcado, no está bloqueado y, si es una rama, nada de ella espera a algo de fuera.
 *
 * Situación: cada entregable está hecho, despriorizado o pendiente (ver
 * `situacionDe`). Lo despriorizado no suma ni se cuenta como no definido, y
 * tampoco bloquea a lo que dependía de él. `porCerrar` señala la rama pendiente
 * a la que ya no le queda nada por hacer debajo: solo falta marcarla como hecha.
 *
 * Personas: las asignaciones no se heredan hacia abajo. Hacia arriba, cada
 * entregable reúne en `personas.deAbajo` a quienes están asignados a algo que
 * cuelga de él y no a él mismo.
 *
 * @returns {{
 *   indice: ReturnType<typeof indexar>,
 *   porId: Map<string, {
 *     id: string, profundidad: number, esHoja: boolean,
 *     criticidad: {valor: string|null, origen: 'propia'|'heredada'|null},
 *     hecho: boolean, motivoHecho: 'propio'|'heredado'|null,
 *     despriorizado: boolean, motivoDespriorizado: 'propio'|'heredado'|'hijos'|null,
 *     pendiente: boolean, porCerrar: boolean,
 *     bloqueadoPor: string[], bloqueoHeredado: string[], bloqueado: boolean, bloquea: string[],
 *     personas: {propias: string[], deAbajo: string[]},
 *     suma: {confirmados: number, noDefinidas: number, incompletas: number, hechos: number, despriorizados: number},
 *     duracion: {enFila: number, enParalelo: number, dias: number}, enParalelo: boolean,
 *   }>,
 *   resumen: {total: object, alta: object, duracion: {enFila: number, enParalelo: number, dias: number}},
 * }}
 * `resumen.duracion` es la de todo lo pendiente: las raíces cuentan como hermanas.
 */
export function derivar(lista) {
  const indice = indexar(lista);
  const { porId: entregables, hijos } = indice;
  const porId = new Map();

  const bajar = (id, padre, profundidad) => {
    const e = entregables.get(id);
    const idsHijos = hijos.get(id);
    const info = {
      id,
      profundidad,
      esHoja: idsHijos.length === 0,
      criticidad: criticidadEfectiva(e.criticidad, padre ? padre.criticidad.valor : null),
      hechoArriba: Boolean(padre && (padre.hechoArriba || entregables.get(padre.id).hecho)),
      despriorizadoArriba: Boolean(padre && (padre.despriorizadoArriba || entregables.get(padre.id).despriorizado)),
      hecho: false,
      motivoHecho: null,
      despriorizado: false,
      motivoDespriorizado: null,
      pendiente: true,
      porCerrar: false,
      bloqueadoPor: [],
      bloqueoHeredado: [],
      bloqueado: false,
      bloquea: [],
      personas: { propias: [...e.asignados], deAbajo: [] },
      suma: sumaVacia(),
      duracion: { ...SIN_DURACION, dias: 0 },
      enParalelo: false,
    };
    porId.set(id, info);

    const infosHijos = idsHijos.map((hijo) => bajar(hijo, info, profundidad + 1));
    const { situacion, motivo } = situacionDe({
      despriorizado: e.despriorizado,
      ancestroDespriorizado: info.despriorizadoArriba,
      hecho: e.hecho,
      ancestroHecho: info.hechoArriba,
      hijos: infosHijos.map((h) => (h.despriorizado ? 'despriorizado' : h.hecho ? 'hecho' : 'pendiente')),
      desgloseIncompleto: e.desgloseIncompleto,
    });
    info.hecho = situacion === 'hecho';
    info.motivoHecho = info.hecho ? motivo : null;
    info.despriorizado = situacion === 'despriorizado';
    info.motivoDespriorizado = info.despriorizado ? motivo : null;
    info.pendiente = situacion === 'pendiente';
    // Con el desglose incompleto todavía pueden aparecer hojas: no está para cerrarla.
    info.porCerrar = info.pendiente && !info.esHoja && !e.desgloseIncompleto && infosHijos.every((h) => !h.pendiente);

    // Personas involucradas: las asignadas al entregable y, aparte, las que solo aparecen en lo que cuelga de él.
    const deAbajo = new Set(infosHijos.flatMap((h) => [...h.personas.propias, ...h.personas.deAbajo]));
    for (const propia of e.asignados) deAbajo.delete(propia);
    info.personas.deAbajo = [...deAbajo];

    if (info.esHoja) {
      if (info.despriorizado) info.suma.despriorizados = e.dias ?? 0;
      else if (info.hecho) info.suma.hechos = estimacionDe(e) ?? 0;
      else if (e.dias === null) info.suma.noDefinidas = 1;
      else info.suma.confirmados = e.dias;
    } else {
      for (const h of infosHijos) acumular(info.suma, h.suma);
      if (e.desgloseIncompleto && info.pendiente) info.suma.incompletas += 1;
    }
    return info;
  };
  for (const raiz of hijos.get(null)) bajar(raiz, null, 0);

  // Bloqueos: una dependencia bloquea mientras siga pendiente (ni hecha ni
  // despriorizada), y el bloqueo de una rama alcanza a todo lo que cuelga de ella.
  const marcarBloqueos = (id, heredado) => {
    const info = porId.get(id);
    const pendientes = entregables.get(id).dependeDe.filter((d) => porId.get(d).pendiente);
    info.bloqueadoPor = pendientes;
    info.bloqueoHeredado = heredado;
    info.bloqueado = info.pendiente && (pendientes.length > 0 || heredado.length > 0);
    if (info.pendiente) for (const d of pendientes) porId.get(d).bloquea.push(id);
    const paraHijos = [...new Set([...heredado, ...pendientes])];
    for (const hijo of hijos.get(id)) marcarBloqueos(hijo, paraHijos);
  };
  for (const raiz of hijos.get(null)) marcarBloqueos(raiz, []);

  // Duración. El mapa guarda los entregables en el orden del árbol, así que lo
  // que cuelga de uno son los que le siguen: con su lugar y su tamaño se sabe
  // si otro está dentro o fuera de él.
  const lugar = new Map([...porId.keys()].map((id, i) => [id, i]));
  const conDias = (duracion) => ({ ...duracion, dias: duracion.enFila + duracion.enParalelo });
  /** @returns {{aporte: {enFila: number, enParalelo: number}, tamano: number, esperas: string[]}} `esperas`: lo pendiente a lo que espera él o algo que cuelga de él. */
  const durar = (id) => {
    const e = entregables.get(id);
    const info = porId.get(id);
    const deHijos = hijos.get(id).map(durar);
    const tamano = 1 + deHijos.reduce((suma, hijo) => suma + hijo.tamano, 0);
    if (!info.pendiente) return { aporte: SIN_DURACION, tamano, esperas: [] };

    const esperas = [...info.bloqueadoPor, ...deHijos.flatMap((hijo) => hijo.esperas)];
    if (info.esHoja) {
      info.enParalelo = e.paralelizable && !info.bloqueado;
      info.duracion = conDias(duracionDeHoja(e.dias ?? 0, info.enParalelo));
      return { aporte: info.duracion, tamano, esperas };
    }
    const esperaAFuera = esperas.some((otro) => lugar.get(otro) < lugar.get(id) || lugar.get(otro) >= lugar.get(id) + tamano);
    info.enParalelo = e.paralelizable && !info.bloqueado && !esperaAFuera;
    info.duracion = conDias(duracionDeRama(deHijos.map((hijo) => hijo.aporte)));
    return { aporte: aporteDeRama(info.duracion, info.enParalelo), tamano, esperas };
  };
  const duracionTotal = conDias(duracionDeRama(hijos.get(null).map((raiz) => durar(raiz).aporte)));

  const resumen = { total: sumaVacia(), alta: sumaVacia(), duracion: duracionTotal };
  for (const [id, info] of porId) {
    delete info.hechoArriba;
    delete info.despriorizadoArriba;
    const propia = sumaVacia();
    if (info.esHoja) acumular(propia, info.suma);
    else if (entregables.get(id).desgloseIncompleto && info.pendiente) propia.incompletas = 1;
    acumular(resumen.total, propia);
    if (info.criticidad.valor === 'alta') acumular(resumen.alta, propia);
  }

  return { indice, porId, resumen };
}

/**
 * Cuántos entregables pendientes cuelgan de `id`, a cualquier profundidad. Es
 * lo que se da por hecho de una vez al marcar hecha una rama: lo dice la
 * confirmación antes de marcarla.
 *
 * @param {ReturnType<typeof derivar>} derivados
 * @param {string} id
 */
export function pendientesQueCuelgan({ indice, porId }, id) {
  return descendientes(indice, id).filter((d) => porId.get(d).pendiente).length;
}

/** "34 d", "2,5 d". */
export function formatoDias(dias) {
  return `${String(Math.round(dias * 100) / 100).replace('.', ',')} d`;
}

export function textoNoDefinidas(cantidad) {
  return cantidad === 1 ? '1 hoja no definida' : `${cantidad} hojas no definidas`;
}

/** "34 d confirmados + 3 hojas no definidas". */
export function textoSuma(suma) {
  const confirmados = `${formatoDias(suma.confirmados)} confirmados`;
  return suma.noDefinidas > 0 ? `${confirmados} + ${textoNoDefinidas(suma.noDefinidas)}` : confirmados;
}
