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
 * En qué situación está un entregable: despriorizado (ya no se tiene que
 * hacer), hecho o pendiente. Se decide en este orden:
 *
 * 1. Si está marcado como despriorizado, él o un ancestro, está despriorizado.
 *    La marca de una rama cubre todo lo que cuelga de ella.
 * 2. Si está marcado como hecho, él o un ancestro, está hecho.
 * 3. Si no, una rama sale de sus hijos, salvo que tenga el desglose incompleto
 *    (todavía le faltan hojas por identificar): con todos despriorizados, está
 *    despriorizada; con todos los demás hechos, está hecha.
 *
 * Lo despriorizado manda sobre lo hecho: deja de contar del todo, también como hecho.
 *
 * @param {{
 *   despriorizado: boolean, ancestroDespriorizado: boolean,
 *   hecho: boolean, ancestroHecho: boolean,
 *   hijos: ('despriorizado'|'hecho'|'pendiente')[], desgloseIncompleto: boolean,
 * }} marcas las suyas, las de sus ancestros y la situación de cada hijo
 * @returns {{situacion: 'despriorizado'|'hecho'|'pendiente', motivo: 'propio'|'heredado'|'hijos'|null}}
 * `motivo` dice de dónde sale: de su marca, de la de un ancestro o de sus hijos. null si está pendiente.
 */
export function situacionDe({ despriorizado, ancestroDespriorizado, hecho, ancestroHecho, hijos, desgloseIncompleto }) {
  if (despriorizado) return { situacion: 'despriorizado', motivo: 'propio' };
  if (ancestroDespriorizado) return { situacion: 'despriorizado', motivo: 'heredado' };
  if (hecho) return { situacion: 'hecho', motivo: 'propio' };
  if (ancestroHecho) return { situacion: 'hecho', motivo: 'heredado' };
  if (hijos.length > 0 && !desgloseIncompleto) {
    const porHacer = hijos.filter((hijo) => hijo !== 'despriorizado');
    if (porHacer.length === 0) return { situacion: 'despriorizado', motivo: 'hijos' };
    if (porHacer.every((hijo) => hijo === 'hecho')) return { situacion: 'hecho', motivo: 'hijos' };
  }
  return { situacion: 'pendiente', motivo: null };
}
