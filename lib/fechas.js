// Fecha tentativa de finalización de un entregable. Módulo puro.
//
// Se guarda como texto "AAAA-MM-DDTHH:00": un día del calendario y una de las
// horas de HORAS, en hora local y sin zona horaria. Con esa forma, dos fechas
// se comparan como textos.

/** Las horas que se pueden elegir, en formato de 24 horas. */
export const HORAS = [9, 14, 18];

/** La hora con la que nace una fecha: el final del día. */
export const HORA_POR_DEFECTO = 18;

export const ETIQUETA_DE_HORA = { 9: '9am', 14: '2pm', 18: '6pm' };

const FORMA = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):00$/;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_DE_LA_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

const dosCifras = (numero) => String(numero).padStart(2, '0');

const MILISEGUNDOS_POR_DIA = 86_400_000;

/** Los días que van desde el 1 de enero de 1970 hasta ese día del calendario. Si el día no existe, null. */
function numeroDeDia(anio, mes, diaDelMes) {
  const enCalendario = new Date(Date.UTC(anio, mes - 1, diaDelMes));
  const existe = enCalendario.getUTCFullYear() === anio && enCalendario.getUTCMonth() === mes - 1 && enCalendario.getUTCDate() === diaDelMes;
  return existe ? enCalendario.getTime() / MILISEGUNDOS_POR_DIA : null;
}

/** Día de la semana de un número de día: 0 es domingo. El 1 de enero de 1970 fue jueves. */
export const diaDeLaSemana = (numero) => (((numero + 4) % 7) + 7) % 7;

const FORMA_DE_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * El número de un día "AAAA-MM-DD": los días que van desde el 1 de enero de
 * 1970. Con números, contar y recorrer días es sumar y restar. null si el texto
 * no es un día que exista.
 */
export function numeroDelDia(dia) {
  const partes = typeof dia === 'string' ? FORMA_DE_DIA.exec(dia) : null;
  if (!partes) return null;
  const [anio, mes, diaDelMes] = partes.slice(1).map(Number);
  return numeroDeDia(anio, mes, diaDelMes);
}

/** Un día del calendario, "AAAA-MM-DD", como el que dan los selectores de fecha. */
export const esDia = (dia) => numeroDelDia(dia) !== null;

/** El día "AAAA-MM-DD" de un número de día. Lo contrario de `numeroDelDia`. */
export function diaDelNumero(numero) {
  const fecha = new Date(numero * MILISEGUNDOS_POR_DIA);
  return `${String(fecha.getUTCFullYear()).padStart(4, '0')}-${dosCifras(fecha.getUTCMonth() + 1)}-${dosCifras(fecha.getUTCDate())}`;
}

/**
 * Descompone una fecha tentativa.
 * @returns {{dia: string, anio: number, mes: number, diaDelMes: number, hora: number}|null}
 * `dia` es "AAAA-MM-DD" y `mes` va de 1 a 12. null si el texto no es una fecha
 * tentativa válida: otra forma, un día que no existe o una hora que no se ofrece.
 */
export function partesDeFecha(fecha) {
  const partes = typeof fecha === 'string' ? FORMA.exec(fecha) : null;
  if (!partes) return null;
  const [anio, mes, diaDelMes, hora] = partes.slice(1).map(Number);
  if (numeroDeDia(anio, mes, diaDelMes) === null || !HORAS.includes(hora)) return null;
  return { dia: fecha.slice(0, 10), anio, mes, diaDelMes, hora };
}

export const esFechaTentativa = (fecha) => partesDeFecha(fecha) !== null;

/** Une un día "AAAA-MM-DD" y una hora de HORAS. No comprueba que el resultado sea válido. */
export function componerFecha(dia, hora) {
  return `${dia}T${dosCifras(hora)}:00`;
}

/** El momento de un `Date`, en hora local y con la forma de las fechas tentativas, para compararlo con ellas. */
export function momentoLocal(fecha) {
  const dia = `${fecha.getFullYear()}-${dosCifras(fecha.getMonth() + 1)}-${dosCifras(fecha.getDate())}`;
  return `${dia}T${dosCifras(fecha.getHours())}:${dosCifras(fecha.getMinutes())}`;
}

/** Si la fecha tentativa ya pasó. `ahora` es un momento como los que da `momentoLocal`. */
export function estaVencida(fecha, ahora) {
  return fecha < ahora;
}

/** "15 dic 2pm". Lleva el año, "15 dic 2027 2pm", cuando no es `anioActual`. */
export function formatoFecha(fecha, anioActual) {
  const { anio, mes, diaDelMes, hora } = partesDeFecha(fecha);
  const dia = `${diaDelMes} ${MESES_CORTOS[mes - 1]}`;
  return `${anio === anioActual ? dia : `${dia} ${anio}`} ${ETIQUETA_DE_HORA[hora]}`;
}

/** "martes 15 de diciembre de 2026, 2pm". */
export function formatoFechaLargo(fecha) {
  const { anio, mes, diaDelMes, hora } = partesDeFecha(fecha);
  const nombreDelDia = DIAS_DE_LA_SEMANA[diaDeLaSemana(numeroDeDia(anio, mes, diaDelMes))];
  return `${nombreDelDia} ${diaDelMes} de ${MESES[mes - 1]} de ${anio}, ${ETIQUETA_DE_HORA[hora]}`;
}

// ---------------------------------------------------------------------------
// Momentos y días hábiles
// ---------------------------------------------------------------------------
//
// Un momento es un texto "AAAA-MM-DDTHH:MM" en hora local, como los que da
// `momentoLocal`. Una fecha tentativa también es un momento.

const FORMA_DE_MOMENTO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** @returns {{numero: number, minutos: number, anio: number, mes: number, diaDelMes: number}|null} `numero`: ver `numeroDeDia`. `minutos`: desde la medianoche. */
function partesDeMomento(momento) {
  const partes = typeof momento === 'string' ? FORMA_DE_MOMENTO.exec(momento) : null;
  if (!partes) return null;
  const [anio, mes, diaDelMes, hora, minuto] = partes.slice(1).map(Number);
  const numero = numeroDeDia(anio, mes, diaDelMes);
  if (numero === null || hora > 23 || minuto > 59) return null;
  return { numero, minutos: hora * 60 + minuto, anio, mes, diaDelMes };
}

export const esMomento = (momento) => partesDeMomento(momento) !== null;

/** Cuántos días del calendario van de un momento a otro, sin mirar la hora: 0 si son del mismo día, 1 si `hasta` es del día siguiente. */
export function diasDeCalendarioEntre(desde, hasta) {
  return partesDeMomento(hasta).numero - partesDeMomento(desde).numero;
}

/** "jue 10 dic". Lleva el año, "jue 10 dic 2025", cuando no es `anioActual`. */
export function formatoDia(momento, anioActual) {
  const { numero, anio, mes, diaDelMes } = partesDeMomento(momento);
  const dia = `${DIAS_CORTOS[diaDeLaSemana(numero)]} ${diaDelMes} ${MESES_CORTOS[mes - 1]}`;
  return anio === anioActual ? dia : `${dia} ${anio}`;
}

/**
 * Unos días seguidos, de `desde` a `hasta` ("AAAA-MM-DD", los dos incluidos):
 * "vie 25 dic" si es uno solo, "lun 1 – vie 19 feb" en un mismo mes y
 * "lun 28 dic – vie 8 ene" entre dos. Lo que se repite en las dos puntas (el
 * mes, el año) se dice una vez, al final; el año, solo si no es `anioActual`.
 */
export function formatoDeDias(desde, hasta, anioActual) {
  const a = partesDeMomento(`${desde}T00:00`);
  const b = partesDeMomento(`${hasta}T00:00`);
  const ultimo = formatoDia(`${hasta}T00:00`, anioActual);
  if (a.numero === b.numero) return ultimo;
  const mismoMes = a.anio === b.anio && a.mes === b.mes;
  const conAnio = a.anio !== b.anio && a.anio !== anioActual;
  const primero = `${DIAS_CORTOS[diaDeLaSemana(a.numero)]} ${a.diaDelMes}${mismoMes ? '' : ` ${MESES_CORTOS[a.mes - 1]}`}${conAnio ? ` ${a.anio}` : ''}`;
  return `${primero} – ${ultimo}`;
}

// La jornada: de lunes a viernes, de 9am a 6pm. La mañana (hasta las 2pm) y la
// tarde valen medio día hábil cada una, igual que las horas de HORAS. Aquí no
// se cuentan feriados ni ausencias: eso lo añade calendario.js sobre esta
// jornada, y por eso la exporta.
export const INICIO_DE_JORNADA = 9 * 60;
export const MEDIODIA_DE_JORNADA = 14 * 60;
export const FIN_DE_JORNADA = 18 * 60;

/** Si el número de día cae de lunes a viernes. */
export const esLaborable = (numero) => diaDeLaSemana(numero) >= 1 && diaDeLaSemana(numero) <= 5;

/** La parte de una jornada, de 0 a 1, que cae entre dos minutos del día. */
function jornadaEntre(desde, hasta) {
  const medioDia = (inicio, fin) => Math.max(0, Math.min(hasta, fin) - Math.max(desde, inicio)) / (fin - inicio) / 2;
  return medioDia(INICIO_DE_JORNADA, MEDIODIA_DE_JORNADA) + medioDia(MEDIODIA_DE_JORNADA, FIN_DE_JORNADA);
}

/** Cuántos días laborables hay del día `primero` al día `ultimo` (números de día), contando los dos. */
export function laborablesEntre(primero, ultimo) {
  const dias = ultimo - primero + 1;
  if (dias <= 0) return 0;
  let cuenta = Math.floor(dias / 7) * 5;
  for (let numero = ultimo - (dias % 7) + 1; numero <= ultimo; numero += 1) if (esLaborable(numero)) cuenta += 1;
  return cuenta;
}

/**
 * Los días hábiles que hay entre dos momentos, con dos decimales. Del primer
 * día y del último cuenta solo la parte de la jornada que queda dentro: a las
 * 2pm de un martes quedan 0,5 hasta las 6pm de ese día. 0 si `hasta` no es posterior.
 */
export function diasHabilesEntre(desde, hasta) {
  const a = partesDeMomento(desde);
  const b = partesDeMomento(hasta);
  if (b.numero < a.numero || (b.numero === a.numero && b.minutos <= a.minutos)) return 0;
  let dias;
  if (a.numero === b.numero) {
    dias = esLaborable(a.numero) ? jornadaEntre(a.minutos, b.minutos) : 0;
  } else {
    dias = laborablesEntre(a.numero + 1, b.numero - 1);
    if (esLaborable(a.numero)) dias += jornadaEntre(a.minutos, FIN_DE_JORNADA);
    if (esLaborable(b.numero)) dias += jornadaEntre(INICIO_DE_JORNADA, b.minutos);
  }
  return Math.round(dias * 100) / 100;
}
