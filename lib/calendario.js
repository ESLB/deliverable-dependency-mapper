// Calendario: qué medias jornadas se trabaja, contando feriados y días libres
// de las personas, y cuentas de días hábiles sobre él. Módulo puro: ninguna
// función modifica lo que recibe; los cambios devuelven un documento nuevo y
// lanzan Error (con mensaje para mostrar) si no se pueden hacer.
//
// La jornada es la de fechas.js: de lunes a viernes, mañana de 9am a 2pm y
// tarde de 2pm a 6pm, medio día hábil cada una. Aquí se le quitan:
//
// - los feriados del documento (`doc.feriados`), que valen para todos;
// - los días libres de cada persona (`persona.libres`), que valen para el
//   trabajo asignado a ella.
//
// Los dos se anotan como rangos: `{ desde: "AAAA-MM-DD", hasta: "AAAA-MM-DD",
// parte: 'dia' | 'manana' | 'tarde' }`, con `desde <= hasta`. La parte se
// aplica a cada día del rango: `manana` del 1 al 3 son tres mañanas.
//
// Las cuentas trabajan con posiciones: minutos desde la medianoche del 1 de
// enero de 1970, en hora local y con decimales. Así una cadena de cuentas no
// arrastra el redondeo de cada paso; los momentos "AAAA-MM-DDTHH:MM" se
// redondean al minuto solo al escribirlos.

import {
  FIN_DE_JORNADA,
  INICIO_DE_JORNADA,
  MEDIODIA_DE_JORNADA,
  diaDelNumero,
  diaDeLaSemana,
  esDia,
  esLaborable,
  esMomento,
  laborablesEntre,
  numeroDelDia,
} from './fechas.js';

/** Las partes de un día que puede cubrir un rango. */
export const PARTES = ['dia', 'manana', 'tarde'];

export const ETIQUETA_DE_PARTE = { dia: 'Todo el día', manana: 'Mañana', tarde: 'Tarde' };

/**
 * Cuántos días de calendario, como mucho, recorre una cuenta mirando feriados
 * y días libres (unos 10 años). Pasado ese tope, lo que quede se cuenta solo
 * con los fines de semana. Un rango absurdo (una persona libre hasta el año
 * 9999) no puede colgar el cálculo ni hacerlo lento; un trabajo de verdad no
 * llega a notarlo.
 */
export const TOPE_DE_DIAS = 3660;

const MINUTOS_POR_DIA = 1440;

// Cada media jornada es un bit: así una parte del día, lo que cubre un rango y
// lo que se trabaja un día son máscaras que se combinan con & y |.
const MANANA = 1;
const TARDE = 2;
const DIA_ENTERO = MANANA | TARDE;
const MASCARA_DE_PARTE = { dia: DIA_ENTERO, manana: MANANA, tarde: TARDE };
const PARTE_DE_MASCARA = { [DIA_ENTERO]: 'dia', [MANANA]: 'manana', [TARDE]: 'tarde' };
const MEDIAS = [
  { bit: MANANA, inicio: INICIO_DE_JORNADA, fin: MEDIODIA_DE_JORNADA },
  { bit: TARDE, inicio: MEDIODIA_DE_JORNADA, fin: FIN_DE_JORNADA },
];

/** Margen para comparar medias jornadas con decimales sin que un resto de 1e-15 abra una jornada más. */
const EPSILON = 1e-9;

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------------------
// Rangos
// ---------------------------------------------------------------------------

/**
 * Errores de un rango ya completado (ver `completarRango`); vacía si vale.
 * Los mensajes no dicen de qué rango se trata: lo antepone quien los muestra.
 * @returns {string[]}
 */
export function erroresDeRango(rango) {
  if (!esObjeto(rango)) return ['debe ser un objeto con «desde», «hasta» y «parte».'];
  const errores = [];
  if (!esDia(rango.desde)) errores.push('«desde» debe ser un día como "2026-12-25".');
  if (!esDia(rango.hasta)) errores.push('«hasta» debe ser un día como "2026-12-25".');
  else if (esDia(rango.desde) && rango.hasta < rango.desde) errores.push('«hasta» no puede ser anterior a «desde».');
  if (!PARTES.includes(rango.parte)) errores.push('«parte» debe ser dia, manana o tarde.');
  return errores;
}

/**
 * Rellena lo que se puede omitir al escribir un rango a mano: sin `hasta` es
 * un solo día, y sin `parte` es el día entero. Lo que no es un objeto queda
 * igual, para que la validación lo señale.
 */
export function completarRango(rango) {
  return esObjeto(rango) ? { ...rango, hasta: rango.hasta ?? rango.desde, parte: rango.parte ?? 'dia' } : rango;
}

/** Copia de la lista ordenada por `desde`; a igualdad, conserva el orden que traía. */
export function ordenarRangos(rangos) {
  return [...rangos].sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
}

/**
 * Una lista de rangos tal como se lee de un archivo: cada uno completado y la
 * lista ordenada. Si algo no tiene forma de rango, se deja como venía para que
 * la validación lo señale en su sitio.
 */
export function normalizarRangos(rangos) {
  if (!Array.isArray(rangos)) return rangos;
  const completos = rangos.map(completarRango);
  return completos.every((r) => esObjeto(r) && typeof r.desde === 'string') ? ordenarRangos(completos) : completos;
}

const mismoRango = (a, b) => a.desde === b.desde && a.hasta === b.hasta && a.parte === b.parte;

/** El rango completado y solo con sus tres campos, o Error con el primer problema. */
export function exigirRango(rango) {
  const completo = completarRango(rango);
  const errores = erroresDeRango(completo);
  if (errores.length) throw new Error(`El rango ${errores[0]}`);
  return { desde: completo.desde, hasta: completo.hasta, parte: completo.parte };
}

/**
 * Agrega un rango a una lista ordenada. Rechaza el que ya está tal cual
 * (mismo `desde`, `hasta` y `parte`); los que se pisan sin ser iguales se
 * admiten, porque cubrir dos veces un día no cambia nada.
 * @param {string} queEs para el mensaje: "ese feriado", "ese día libre de «Ana»"
 */
export function agregarRango(rangos, rango, queEs) {
  const nuevo = exigirRango(rango);
  if (rangos.some((r) => mismoRango(r, nuevo))) throw new Error(`Ya está anotado ${queEs}.`);
  return ordenarRangos([...rangos, nuevo]);
}

/** Quita de la lista el rango igual a `rango`. Si no está, devuelve la misma lista. */
export function quitarRango(rangos, rango) {
  const buscado = completarRango(rango);
  return rangos.some((r) => mismoRango(r, buscado)) ? rangos.filter((r) => !mismoRango(r, buscado)) : rangos;
}

/** Agrega un feriado a `doc.feriados`. Ver `agregarRango`. */
export function agregarFeriado(doc, rango) {
  return { ...doc, feriados: agregarRango(doc.feriados ?? [], rango, 'ese feriado') };
}

/** Quita un feriado de `doc.feriados`. Si no estaba, devuelve el mismo documento. */
export function quitarFeriado(doc, rango) {
  const feriados = doc.feriados ?? [];
  const quedan = quitarRango(feriados, rango);
  return quedan === feriados ? doc : { ...doc, feriados: quedan };
}

// ---------------------------------------------------------------------------
// Posiciones y momentos
// ---------------------------------------------------------------------------

/** El último momento que se puede escribir con cuatro cifras de año. Una cuenta que se pasa (unos días absurdos) se queda aquí. */
const POSICION_MAXIMA = numeroDelDia('9999-12-31') * MINUTOS_POR_DIA + FIN_DE_JORNADA;

/** La posición de un momento "AAAA-MM-DDTHH:MM". Lanza Error si no es un momento. */
export function posicionDe(momento) {
  if (!esMomento(momento)) throw new Error(`«${momento}» no es un momento como "2026-12-15T16:40".`);
  return numeroDelDia(momento.slice(0, 10)) * MINUTOS_POR_DIA + Number(momento.slice(11, 13)) * 60 + Number(momento.slice(14, 16));
}

/** El momento "AAAA-MM-DDTHH:MM" de una posición, redondeado al minuto. */
export function momentoDe(posicion) {
  const redondeada = Math.round(Math.min(posicion, POSICION_MAXIMA));
  const numero = Math.floor(redondeada / MINUTOS_POR_DIA);
  const minutos = redondeada - numero * MINUTOS_POR_DIA;
  const dosCifras = (n) => String(n).padStart(2, '0');
  return `${diaDelNumero(numero)}T${dosCifras(Math.floor(minutos / 60))}:${dosCifras(minutos % 60)}`;
}

/** El día "AAAA-MM-DD" que va `dias` días de calendario después de `dia` (antes, si es negativo). */
export function sumarDias(dia, dias) {
  return diaDelNumero(numeroDelDia(dia) + dias);
}

// ---------------------------------------------------------------------------
// El calendario
// ---------------------------------------------------------------------------

/**
 * Los rangos como números de día y máscaras, ordenados por `desde`. Lo que no
 * es un rango válido no se tiene en cuenta: con un documento validado no hay.
 */
function tramosDe(rangos) {
  if (!Array.isArray(rangos)) return [];
  return ordenarRangos(rangos.map(completarRango).filter((r) => erroresDeRango(r).length === 0)).map((r) => ({
    desde: numeroDelDia(r.desde),
    hasta: numeroDelDia(r.hasta),
    mascara: MASCARA_DE_PARTE[r.parte],
  }));
}

/** Las medias jornadas que cubren los tramos ese día. */
function cubiertoEn(tramos, numero) {
  let mascara = 0;
  for (const tramo of tramos) {
    if (tramo.desde > numero) break;
    if (numero <= tramo.hasta) mascara |= tramo.mascara;
  }
  return mascara;
}

/**
 * El calendario de un documento, listo para las cuentas: sus feriados y los
 * días libres de cada persona. Es opaco: se pasa tal cual a las funciones de
 * este módulo. Guarda por dentro lo que ya calculó, así que conviene crear uno
 * por documento y reusarlo.
 *
 * @param {{feriados?: object[], personas?: {id: string, libres?: object[]}[]}} doc
 */
export function calendarioDe(doc) {
  return {
    feriados: tramosDe(doc?.feriados),
    libres: new Map((Array.isArray(doc?.personas) ? doc.personas : []).map((p) => [p.id, tramosDe(p.libres)])),
    contextos: new Map(),
  };
}

const SIN_CALENDARIO = calendarioDe({});

/**
 * Lo que necesita una cuenta para un calendario y un conjunto de personas:
 * hasta qué día hay algo anotado (después, solo cuentan los fines de semana) y
 * qué medias jornadas se trabaja cada día. Se guarda en el calendario por
 * conjunto de personas.
 */
function contextoDe({ calendario, personas } = {}) {
  const cal = calendario ?? SIN_CALENDARIO;
  const ids = [...new Set(personas ?? [])].sort();
  const clave = ids.join('\u0000');
  if (cal.contextos.has(clave)) return cal.contextos.get(clave);

  const deLasPersonas = ids.map((id) => cal.libres.get(id) ?? []);
  const todos = [cal.feriados, ...deLasPersonas].flat();
  const ultimo = todos.reduce((mayor, tramo) => Math.max(mayor, tramo.hasta), -Infinity);
  const porDia = new Map();
  const contexto = {
    ultimo,
    /** Las medias jornadas en que se trabaja ese día laborable (máscara), mirando feriados y días libres. */
    trabajado(numero) {
      if (porDia.has(numero)) return porDia.get(numero);
      // Un feriado lo quita para todos. Con personas, se trabaja si al menos una
      // no la tiene libre: con varias asignadas, el trabajo avanza mientras alguna esté.
      let mascara = DIA_ENTERO & ~cubiertoEn(cal.feriados, numero);
      if (deLasPersonas.length > 0) {
        let alguna = 0;
        for (const tramos of deLasPersonas) alguna |= DIA_ENTERO & ~cubiertoEn(tramos, numero);
        mascara &= alguna;
      }
      porDia.set(numero, mascara);
      return mascara;
    },
  };
  cal.contextos.set(clave, contexto);
  return contexto;
}

/** Las medias jornadas que se trabaja un día. `sinAusencias`: pasado el tope, solo cuentan los fines de semana. */
function trabajadoEn(contexto, numero, sinAusencias) {
  if (!esLaborable(numero)) return 0;
  if (sinAusencias || numero > contexto.ultimo) return DIA_ENTERO;
  return contexto.trabajado(numero);
}

/**
 * @typedef {{calendario?: ReturnType<typeof calendarioDe>|null, personas?: string[]}} Opciones
 * `calendario`: sin él, no hay feriados ni días libres. `personas`: ids de las
 * personas cuyo trabajo se cuenta; sin ninguna, solo miran los feriados.
 */

/**
 * Lo que se trabaja de cada media jornada de un día: 1 o 0.
 *
 * - 0 en sábado y domingo, y si un feriado la cubre;
 * - sin personas, 1;
 * - con personas, 1 si al menos una no la tiene libre, 0 si todas la tienen libre.
 *
 * @param {ReturnType<typeof calendarioDe>|null} calendario
 * @param {string} dia "AAAA-MM-DD"
 * @param {string[]} [personas]
 * @returns {{manana: 0|1, tarde: 0|1}}
 */
export function capacidadDelDia(calendario, dia, personas = []) {
  const numero = numeroDelDia(dia);
  const mascara = trabajadoEn(contextoDe({ calendario, personas }), numero, false);
  return { manana: mascara & MANANA ? 1 : 0, tarde: mascara & TARDE ? 1 : 0 };
}

/**
 * Para pintar el fondo de un día: si es fin de semana y si es feriado, entero
 * o de medio día. No mira días libres de personas.
 * @param {ReturnType<typeof calendarioDe>|null} calendario
 * @param {string} dia "AAAA-MM-DD"
 * @returns {{finDeSemana: boolean, feriado: 'dia'|'manana'|'tarde'|null}}
 */
export function fondoDelDia(calendario, dia) {
  const numero = numeroDelDia(dia);
  return {
    finDeSemana: !esLaborable(numero),
    feriado: PARTE_DE_MASCARA[cubiertoEn((calendario ?? SIN_CALENDARIO).feriados, numero)] ?? null,
  };
}

/**
 * La primera posición desde `posicion` (incluida) en que se trabaja: dentro de
 * una media jornada que cuenta. A las 6pm de un viernes es el lunes a las 9am.
 * @param {number} posicion
 * @param {Opciones} [opciones]
 * @returns {number}
 */
export function primeraPosicionHabil(posicion, opciones) {
  const contexto = contextoDe(opciones);
  let numero = Math.floor(posicion / MINUTOS_POR_DIA);
  let minuto = posicion - numero * MINUTOS_POR_DIA;
  // Termina: pasado el último rango, o el tope, todo día laborable se trabaja entero.
  for (let pasos = 0; ; pasos += 1) {
    const trabajado = trabajadoEn(contexto, numero, pasos > TOPE_DE_DIAS);
    for (const media of MEDIAS) {
      if (trabajado & media.bit && minuto < media.fin) return numero * MINUTOS_POR_DIA + Math.max(minuto, media.inicio);
    }
    numero += 1;
    minuto = 0;
  }
}

/**
 * La posición en la que se terminan `dias` días hábiles de trabajo empezando
 * en `posicion`: el primer momento en que están hechos. Admite decimales; dentro
 * de cada media jornada el avance es lineal, como en `diasHabilesEntre`. Con 0
 * días (o menos) devuelve la misma posición.
 * @param {number} posicion
 * @param {number} dias
 * @param {Opciones} [opciones]
 * @returns {number}
 */
export function avanzarPosicion(posicion, dias, opciones) {
  if (!(dias > 0)) return posicion;
  const contexto = contextoDe(opciones);
  let numero = Math.floor(posicion / MINUTOS_POR_DIA);
  let minuto = posicion - numero * MINUTOS_POR_DIA;
  let restante = dias * 2; // en medias jornadas
  for (let pasos = 0; ; pasos += 1) {
    const sinAusencias = pasos > TOPE_DE_DIAS;
    // Donde ya no hay nada anotado, las semanas enteras se saltan de una vez:
    // un trabajo de 210 días no se recorre día a día.
    if (minuto === 0 && restante > 10 && diaDeLaSemana(numero) === 1 && (sinAusencias || numero > contexto.ultimo)) {
      const semanas = Math.ceil(restante / 10) - 1;
      numero += semanas * 7;
      restante -= semanas * 10;
    }
    const trabajado = trabajadoEn(contexto, numero, sinAusencias);
    for (const media of MEDIAS) {
      if (!(trabajado & media.bit) || minuto >= media.fin) continue;
      const desde = Math.max(minuto, media.inicio);
      const largo = media.fin - media.inicio;
      const disponible = (media.fin - desde) / largo;
      if (restante <= disponible + EPSILON) return numero * MINUTOS_POR_DIA + desde + Math.min(restante, disponible) * largo;
      restante -= disponible;
    }
    numero += 1;
    minuto = 0;
  }
}

/**
 * Los días hábiles entre dos posiciones, con dos decimales, como
 * `diasHabilesEntre` pero quitando feriados y, con personas, las medias
 * jornadas que todas tienen libres. Sin calendario da lo mismo que
 * `diasHabilesEntre`. 0 si `hasta` no es posterior.
 * @param {number} desde
 * @param {number} hasta
 * @param {Opciones} [opciones]
 * @returns {number}
 */
export function habilesEntrePosiciones(desde, hasta, opciones) {
  if (!(hasta > desde)) return 0;
  const contexto = contextoDe(opciones);
  let numero = Math.floor(desde / MINUTOS_POR_DIA);
  let minuto = desde - numero * MINUTOS_POR_DIA;
  const ultimoDia = Math.floor(hasta / MINUTOS_POR_DIA);
  const minutoFinal = hasta - ultimoDia * MINUTOS_POR_DIA;
  let medias = 0;
  for (let pasos = 0; numero <= ultimoDia; pasos += 1) {
    const sinAusencias = pasos > TOPE_DE_DIAS;
    // Los días enteros donde ya no hay nada anotado se cuentan de una vez.
    if (minuto === 0 && numero < ultimoDia && (sinAusencias || numero > contexto.ultimo)) {
      medias += 2 * laborablesEntre(numero, ultimoDia - 1);
      numero = ultimoDia;
      continue;
    }
    const tope = numero === ultimoDia ? minutoFinal : MINUTOS_POR_DIA;
    const trabajado = trabajadoEn(contexto, numero, sinAusencias);
    for (const media of MEDIAS) {
      if (trabajado & media.bit) medias += Math.max(0, Math.min(tope, media.fin) - Math.max(minuto, media.inicio)) / (media.fin - media.inicio);
    }
    numero += 1;
    minuto = 0;
  }
  return Math.round((medias / 2) * 100) / 100;
}

/** `primeraPosicionHabil` con momentos "AAAA-MM-DDTHH:MM". */
export function primerMomentoHabil(momento, opciones) {
  return momentoDe(primeraPosicionHabil(posicionDe(momento), opciones));
}

/** `avanzarPosicion` con momentos: "2026-12-11T14:00" más 1 día es "2026-12-14T14:00". */
export function avanzarDiasHabiles(momento, dias, opciones) {
  return momentoDe(avanzarPosicion(posicionDe(momento), dias, opciones));
}

/** `habilesEntrePosiciones` con momentos. */
export function habilesEntre(desde, hasta, opciones) {
  return habilesEntrePosiciones(posicionDe(desde), posicionDe(hasta), opciones);
}
