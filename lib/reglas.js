// Reglas del dominio. Si cambia una definición o una regla, se cambia aquí.
// Módulo puro: lo usan el servidor, las pruebas y el navegador.

/** Niveles de criticidad y de urgencia, de menor a mayor. */
export const NIVELES = ['baja', 'media', 'alta'];

export const ETIQUETAS = { alta: 'Alta', media: 'Media', baja: 'Baja' };

export const DEFINICION_CRITICIDAD = {
  alta: 'Tiene que salir lo mejor posible. Un problema escala a toda la organización. Casi imposible de postergar.',
  media: 'Importante. Un problema se maneja sin escalar. Difícil de postergar.',
  baja: 'Lo primero en caer en momentos difíciles. Postergable.',
};

export const DEFINICION_URGENCIA = {
  alta: 'Tendría que salir ahora mismo.',
  media: 'En las próximas 4 semanas.',
  baja: 'En los próximos meses.',
};

/** Criticidad con la que nace una raíz nueva. Un hijo nuevo nace heredando. */
export const CRITICIDAD_RAIZ_NUEVA = 'media';

export const esNivel = (valor) => NIVELES.includes(valor);

/** Posición del nivel en la escala; -1 si no hay nivel. */
export const pesoNivel = (valor) => NIVELES.indexOf(valor);

/**
 * La regla de herencia de la criticidad, en un solo lugar.
 *
 * Un entregable hereda la criticidad efectiva de su padre y puede tener una
 * propia más alta. La efectiva es la más alta de las dos.
 *
 * @param {string|null} propia   la que tiene asignada el entregable (null = hereda)
 * @param {string|null} heredada la efectiva de su padre (null si es raíz)
 * @returns {{valor: string|null, origen: 'propia'|'heredada'|null}}
 */
export function criticidadEfectiva(propia, heredada) {
  if (propia == null && heredada == null) return { valor: null, origen: null };
  if (propia != null && pesoNivel(propia) >= pesoNivel(heredada)) {
    return { valor: propia, origen: 'propia' };
  }
  return { valor: heredada, origen: 'heredada' };
}

/**
 * Cuándo un entregable cuenta como hecho.
 *
 * - Si está marcado, está hecho.
 * - Si un ancestro está marcado, todo lo que cuelga de él está hecho.
 * - Una rama con todos sus hijos hechos está hecha, salvo que tenga el
 *   desglose incompleto: todavía le faltan hojas por identificar.
 *
 * @returns {'propio'|'heredado'|'hijos'|null} por qué está hecho, o null si sigue pendiente
 */
export function motivoHecho({ marcado, ancestroMarcado, hijosHechos, desgloseIncompleto }) {
  if (marcado) return 'propio';
  if (ancestroMarcado) return 'heredado';
  if (hijosHechos.length > 0 && hijosHechos.every(Boolean) && !desgloseIncompleto) return 'hijos';
  return null;
}
