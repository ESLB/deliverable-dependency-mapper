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

const dosCifras = (numero) => String(numero).padStart(2, '0');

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
  const enCalendario = new Date(Date.UTC(anio, mes - 1, diaDelMes));
  const existe = enCalendario.getUTCFullYear() === anio && enCalendario.getUTCMonth() === mes - 1 && enCalendario.getUTCDate() === diaDelMes;
  if (!existe || !HORAS.includes(hora)) return null;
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
  const diaDeLaSemana = DIAS_DE_LA_SEMANA[new Date(Date.UTC(anio, mes - 1, diaDelMes)).getUTCDay()];
  return `${diaDeLaSemana} ${diaDelMes} de ${MESES[mes - 1]} de ${anio}, ${ETIQUETA_DE_HORA[hora]}`;
}
