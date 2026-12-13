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
 * 3. Si no, una rama con todos sus hijos despriorizados está despriorizada,
 *    salvo que tenga el desglose incompleto (todavía le faltan hojas por
 *    identificar).
 *
 * Una rama nunca queda hecha por sus hijos: aunque todos lo estén, sigue
 * pendiente hasta que se marca. Terminar las partes no es dar por terminado el todo.
 *
 * Lo despriorizado manda sobre lo hecho: deja de contar del todo, también como hecho.
 *
 * @param {{
 *   despriorizado: boolean, ancestroDespriorizado: boolean,
 *   hecho: boolean, ancestroHecho: boolean,
 *   hijos: ('despriorizado'|'hecho'|'pendiente')[], desgloseIncompleto: boolean,
 * }} marcas las suyas, las de sus ancestros y la situación de cada hijo
 * @returns {{situacion: 'despriorizado'|'hecho'|'pendiente', motivo: 'propio'|'heredado'|'hijos'|null}}
 * `motivo` dice de dónde sale: de su marca, de la de un ancestro o, solo para lo despriorizado, de sus hijos. null si está pendiente.
 */
export function situacionDe({ despriorizado, ancestroDespriorizado, hecho, ancestroHecho, hijos, desgloseIncompleto }) {
  if (despriorizado) return { situacion: 'despriorizado', motivo: 'propio' };
  if (ancestroDespriorizado) return { situacion: 'despriorizado', motivo: 'heredado' };
  if (hecho) return { situacion: 'hecho', motivo: 'propio' };
  if (ancestroHecho) return { situacion: 'hecho', motivo: 'heredado' };
  if (hijos.length > 0 && !desgloseIncompleto && hijos.every((hijo) => hijo === 'despriorizado')) {
    return { situacion: 'despriorizado', motivo: 'hijos' };
  }
  return { situacion: 'pendiente', motivo: null };
}

/**
 * La estimación inicial de una hoja: la que quedó fijada o, mientras no se
 * haya fijado ninguna, los días que le faltan.
 * @returns {number|null}
 */
export function estimacionDe({ estimacionInicial, dias }) {
  return estimacionInicial ?? dias;
}

/**
 * La estimación inicial con la que queda una hoja cuando cambian sus días que
 * faltan. Se fija sola una vez y ya no se mueve: vale lo que tenía antes del
 * cambio o, si no tenía nada, lo que se le pone ahora.
 * @param {{estimacionInicial: number|null, dias: number|null}} anterior la hoja antes del cambio
 * @param {number|null} diasNuevos
 * @returns {number|null}
 */
export function estimacionAlCambiarDias(anterior, diasNuevos) {
  return anterior.estimacionInicial ?? anterior.dias ?? diasNuevos;
}

/**
 * Tamaño a ojo de un entregable, en días hábiles, de menor a mayor. Solo sirve
 * para dibujar el Gantt (ver gantt.js): una hoja sin días se dibuja con lo que
 * dice su tamaño, y una rama a la que le falta definir se alarga hasta él. No
 * entra en sumas, duración ni plazos: es una impresión, no una estimación.
 */
export const TAMANOS = { minimo: 5, pequeno: 21, mediano: 84, grande: 210 };

export const ETIQUETA_DE_TAMANO = {
  minimo: 'Mínimo (≈ 1 semana)',
  pequeno: 'Pequeño (≈ 1 mes)',
  mediano: 'Mediano (≈ 4 meses)',
  grande: 'Grande (≈ 10 meses)',
};

export const esTamano = (valor) => typeof valor === 'string' && Object.hasOwn(TAMANOS, valor);

/**
 * La duración, a diferencia del esfuerzo, cuenta que hay trabajo que se puede
 * hacer a la vez. Tiene dos partes, en días:
 *
 * - `enFila`: lo que va uno detrás de otro. Se suma.
 * - `enParalelo`: lo que se puede superponer. De todo ello cuenta solo lo más largo.
 *
 * La duración es `enFila + enParalelo`. Las reglas:
 *
 * 1. Una hoja pone sus días en `enParalelo` si está marcada como paralelizable
 *    y no está bloqueada; si no, en `enFila`. Mientras espere a algo, no se
 *    superpone con nada.
 * 2. Una rama suma el `enFila` de sus hijos y se queda con el mayor `enParalelo`.
 * 3. Una rama sube a su padre esas dos partes tal cual. Solo si está marcada
 *    como paralelizable y nada de ella espera a algo de fuera, sube entera como
 *    `enParalelo`: toda la rama se hace a la vez que lo demás.
 *
 * Lo hecho y lo despriorizado no dura nada.
 */
export const SIN_DURACION = Object.freeze({ enFila: 0, enParalelo: 0 });

/** Regla 1. @returns {{enFila: number, enParalelo: number}} */
export function duracionDeHoja(dias, enParalelo) {
  return enParalelo ? { enFila: 0, enParalelo: dias } : { enFila: dias, enParalelo: 0 };
}

/** Regla 2. `aportes` es lo que sube cada hijo. @returns {{enFila: number, enParalelo: number}} */
export function duracionDeRama(aportes) {
  return {
    enFila: aportes.reduce((suma, aporte) => suma + aporte.enFila, 0),
    enParalelo: aportes.reduce((mayor, aporte) => Math.max(mayor, aporte.enParalelo), 0),
  };
}

/** Regla 3. Lo que una rama sube a su padre. @returns {{enFila: number, enParalelo: number}} */
export function aporteDeRama(duracion, enParalelo) {
  return enParalelo ? { enFila: 0, enParalelo: duracion.enFila + duracion.enParalelo } : duracion;
}
