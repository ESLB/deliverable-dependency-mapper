// Todo lo que se calcula a partir de la lista y no se guarda: criticidad
// efectiva, situación (hecho, despriorizado o pendiente), bloqueos, sumas por
// rama y resumen general. Módulo puro.

import { indexar } from './arbol.js';
import { criticidadEfectiva, situacionDe } from './reglas.js';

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
 * - `confirmados`: días de sus hojas pendientes con estimado.
 * - `noDefinidas`: cuántas hojas pendientes no tienen estimado. No suman días.
 * - `incompletas`: cuántas ramas pendientes tienen el desglose incompleto, contándose a sí misma.
 * - `hechos`: días de sus hojas ya hechas. Es informativo; no entra en lo pendiente.
 * - `despriorizados`: días de sus hojas despriorizadas. También informativo.
 * Los días de un entregable con hijos son un objetivo y nunca se suman.
 *
 * Situación: cada entregable está hecho, despriorizado o pendiente (ver
 * `situacionDe`). Lo despriorizado no suma ni se cuenta como no definido, y
 * tampoco bloquea a lo que dependía de él.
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
 *     hecho: boolean, motivoHecho: 'propio'|'heredado'|'hijos'|null,
 *     despriorizado: boolean, motivoDespriorizado: 'propio'|'heredado'|'hijos'|null,
 *     pendiente: boolean,
 *     bloqueadoPor: string[], bloqueoHeredado: string[], bloqueado: boolean, bloquea: string[],
 *     personas: {propias: string[], deAbajo: string[]},
 *     suma: {confirmados: number, noDefinidas: number, incompletas: number, hechos: number, despriorizados: number},
 *   }>,
 *   resumen: {total: object, alta: object},
 * }}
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
      bloqueadoPor: [],
      bloqueoHeredado: [],
      bloqueado: false,
      bloquea: [],
      personas: { propias: [...e.asignados], deAbajo: [] },
      suma: sumaVacia(),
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

    // Personas involucradas: las asignadas al entregable y, aparte, las que solo aparecen en lo que cuelga de él.
    const deAbajo = new Set(infosHijos.flatMap((h) => [...h.personas.propias, ...h.personas.deAbajo]));
    for (const propia of e.asignados) deAbajo.delete(propia);
    info.personas.deAbajo = [...deAbajo];

    if (info.esHoja) {
      if (info.despriorizado) info.suma.despriorizados = e.dias ?? 0;
      else if (info.hecho) info.suma.hechos = e.dias ?? 0;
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

  const resumen = { total: sumaVacia(), alta: sumaVacia() };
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
