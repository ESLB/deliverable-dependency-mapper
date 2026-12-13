// La escala del Gantt: qué días se dibujan, dónde cae cada momento en
// píxeles y qué dice la cabecera del tiempo. Módulo puro.
//
// Cada día ocupa el mismo ancho, también el sábado y el domingo, para que el
// tiempo se lea de un vistazo. Dentro de un día solo cuenta la jornada: las
// 9am son su borde izquierdo y las 6pm el derecho, así que una hoja de un día
// llena su casilla, y la que termina el viernes a las 6pm toca la que empieza
// el lunes a las 9am. Las 2pm caen donde termina la mañana (5 de 9 horas).

import { sumarDias } from './calendario.js';
import { FIN_DE_JORNADA, INICIO_DE_JORNADA, diaDeLaSemana, numeroDelDia } from './fechas.js';

/**
 * Las escalas que se pueden elegir.
 * - `pxPorDia`: ancho de un día.
 * - `margen`: días de calendario que se dejan después de lo último que se dibuja.
 * - `tope`: días de calendario que se dibujan como mucho. Un programa con todo
 *   en fila puede acabar dentro de muchos años; más allá del tope no se dibuja
 *   (la página lo dice). Con el ancho de cada escala, el tope da entre 7.000 y
 *   11.000 píxeles: lo bastante para un plan de verdad y nada que trabe la página.
 * - `fondo`: si se sombrean los fines de semana y los feriados (en Meses un día
 *   mide 3 píxeles y solo sería ruido).
 */
export const ESCALAS = {
  dias: { pxPorDia: 30, margen: 7, tope: 366, fondo: true },
  semanas: { pxPorDia: 12, margen: 14, tope: 3 * 366, fondo: true },
  meses: { pxPorDia: 3, margen: 31, tope: 10 * 366, fondo: false },
};

export const ETIQUETA_DE_ESCALA = { dias: 'Días', semanas: 'Semanas', meses: 'Meses' };

/** Si el último repaso fue hace como mucho estos días, el Gantt empieza en su semana para que se vea su corte. */
export const DIAS_DE_REPASO_RECIENTE = 28;

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

const diaDe = (momento) => momento.slice(0, 10);
const minutosDe = (momento) => Number(momento.slice(11, 13)) * 60 + Number(momento.slice(14, 16));
const mayor = (a, b) => (a > b ? a : b);

/** El lunes de la semana de un día "AAAA-MM-DD" (el mismo día si es lunes). */
export function lunesDe(dia) {
  return sumarDias(dia, -((diaDeLaSemana(numeroDelDia(dia)) + 6) % 7));
}

/** El último día del mes de un día "AAAA-MM-DD". */
function finDeMes(dia) {
  const [anio, mes] = dia.split('-').map(Number);
  const siguiente = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, '0')}-01`;
  return sumarDias(siguiente, -1);
}

/**
 * Los días que dibuja el Gantt, "AAAA-MM-DD" los dos incluidos.
 *
 * Empieza el lunes de la semana de hoy o, si el último repaso fue en las
 * últimas cuatro semanas, el lunes de la semana de ese repaso: así se ve su
 * corte. Termina pasado el fin del programa (y las `fechas` que haya que
 * dibujar, como las tentativas), con el margen de la escala, al final de esa
 * semana (o de ese mes en la escala Meses). Si eso pasa del tope de la escala,
 * se corta ahí.
 *
 * @param {{ahora: string, fin: string, fechas?: string[], repasos?: {fecha: string}[], escala: keyof ESCALAS}} datos momentos "AAAA-MM-DDTHH:MM"
 * @returns {{desde: string, hasta: string, recortado: boolean, ultimoDia: string}}
 * `ultimoDia`: el último día con algo que dibujar, se vea o no.
 */
export function rangoDelGantt({ ahora, fin, fechas = [], repasos = [], escala }) {
  const { margen, tope } = ESCALAS[escala];
  const hoy = diaDe(ahora);
  let desde = lunesDe(hoy);
  const repaso = repasos.at(-1) && diaDe(repasos.at(-1).fecha);
  if (repaso && repaso <= hoy && numeroDelDia(hoy) - numeroDelDia(repaso) <= DIAS_DE_REPASO_RECIENTE) desde = lunesDe(repaso);

  const ultimoDia = [diaDe(fin), ...fechas.map(diaDe)].reduce(mayor, hoy);
  const conMargen = sumarDias(ultimoDia, margen);
  const hasta = escala === 'meses' ? finDeMes(conMargen) : sumarDias(lunesDe(conMargen), 6);
  const maximo = sumarDias(desde, tope - 1);
  return hasta > maximo ? { desde, hasta: maximo, recortado: true, ultimoDia } : { desde, hasta, recortado: false, ultimoDia };
}

/** La parte de la jornada, de 0 a 1, que ya pasó a esa hora: 0 hasta las 9am, 1 desde las 6pm. */
function parteDeLaJornada(minutos) {
  return Math.min(1, Math.max(0, (minutos - INICIO_DE_JORNADA) / (FIN_DE_JORNADA - INICIO_DE_JORNADA)));
}

/**
 * La regla de un rango y una escala: dónde cae cada cosa, en píxeles desde el
 * borde izquierdo del primer día.
 * @param {{desde: string, hasta: string}} rango
 * @param {keyof ESCALAS} escala
 */
export function reglaDe({ desde, hasta }, escala) {
  const { pxPorDia } = ESCALAS[escala];
  const primero = numeroDelDia(desde);
  const dias = numeroDelDia(hasta) - primero + 1;
  return {
    desde,
    hasta,
    escala,
    pxPorDia,
    dias,
    ancho: dias * pxPorDia,
    /** El borde izquierdo de un día "AAAA-MM-DD". */
    xDelDia: (dia) => (numeroDelDia(dia) - primero) * pxPorDia,
    /** Un momento "AAAA-MM-DDTHH:MM". Puede caer fuera de 0…ancho. */
    x: (momento) => (numeroDelDia(diaDe(momento)) - primero + parteDeLaJornada(minutosDe(momento))) * pxPorDia,
    /** El día "AAAA-MM-DD" que hay en un punto, o null fuera del rango. */
    diaEn: (x) => (x < 0 || x >= dias * pxPorDia ? null : sumarDias(desde, Math.floor(x / pxPorDia))),
  };
}

/** "dic 2026" en el primer tramo y en enero; el resto, "feb". */
const textoDeMes = (dia, primero) => {
  const [anio, mes] = dia.split('-').map(Number);
  return primero || mes === 1 ? `${MESES_CORTOS[mes - 1]} ${anio}` : MESES_CORTOS[mes - 1];
};

/** "lun 14 dic", sin año. */
const diaCorto = (dia) => {
  const [, mes, diaDelMes] = dia.split('-').map(Number);
  return `${DIAS_CORTOS[diaDeLaSemana(numeroDelDia(dia))]} ${diaDelMes} ${MESES_CORTOS[mes - 1]}`;
};

/**
 * Tramos seguidos del rango que empiezan cuando `empieza(dia)` es cierto (y en
 * el primer día): {desde, hasta} con sus días, recortados al rango.
 */
function tramos(regla, empieza) {
  const lista = [];
  for (let i = 0; i < regla.dias; i += 1) {
    const dia = sumarDias(regla.desde, i);
    if (i === 0 || empieza(dia)) lista.push({ desde: dia, hasta: dia });
    else lista.at(-1).hasta = dia;
  }
  return lista;
}

/**
 * Lo que dice la cabecera del tiempo, en dos filas. Cada pieza es
 * {x, ancho, texto, titulo}; las de abajo de la escala Días llevan además
 * `finDeSemana`.
 * - Días: meses arriba; cada día abajo, con su número.
 * - Semanas: meses arriba; cada semana abajo, con el número de su lunes.
 * - Meses: años arriba; cada mes abajo.
 * @param {ReturnType<typeof reglaDe>} regla
 */
export function cabeceraDe(regla) {
  const pieza = ({ desde, hasta }, texto, titulo) => ({
    x: regla.xDelDia(desde),
    ancho: regla.xDelDia(hasta) - regla.xDelDia(desde) + regla.pxPorDia,
    texto,
    titulo,
  });
  const meses = tramos(regla, (dia) => dia.endsWith('-01'));
  const [anio] = regla.desde.split('-');
  if (regla.escala === 'meses') {
    return {
      arriba: tramos(regla, (dia) => dia.endsWith('-01-01')).map((t) => pieza(t, t.desde.slice(0, 4), t.desde.slice(0, 4))),
      abajo: meses.map((t) => pieza(t, MESES_CORTOS[Number(t.desde.slice(5, 7)) - 1], textoDeMes(t.desde, true))),
    };
  }
  const arriba = meses.map((t, i) => pieza(t, textoDeMes(t.desde, i === 0), textoDeMes(t.desde, true)));
  if (regla.escala === 'semanas') {
    const semanas = tramos(regla, (dia) => diaDeLaSemana(numeroDelDia(dia)) === 1);
    return { arriba, abajo: semanas.map((t) => pieza(t, String(Number(t.desde.slice(8))), `Semana del ${diaCorto(t.desde)}${t.desde.slice(0, 4) === anio ? '' : ` ${t.desde.slice(0, 4)}`}`)) };
  }
  const dias = tramos(regla, () => true);
  return {
    arriba,
    abajo: dias.map((t) => ({ ...pieza(t, String(Number(t.desde.slice(8))), diaCorto(t.desde)), finDeSemana: diaDeLaSemana(numeroDelDia(t.desde)) % 6 === 0 })),
  };
}

/**
 * Las líneas verticales del fondo: el principio de cada mes (`fuerte`) y, en
 * Días y Semanas, el de cada semana.
 * @returns {{x: number, fuerte: boolean}[]}
 */
export function lineasDe(regla) {
  const lineas = [];
  for (let i = 1; i < regla.dias; i += 1) {
    const dia = sumarDias(regla.desde, i);
    const lunes = diaDeLaSemana(numeroDelDia(dia)) === 1;
    if (dia.endsWith('-01')) lineas.push({ x: i * regla.pxPorDia, fuerte: true });
    else if (lunes && regla.escala !== 'meses') lineas.push({ x: i * regla.pxPorDia, fuerte: false });
  }
  return lineas;
}

/** Los fines de semana del rango, cada uno de una pieza: {x, ancho}. */
export function finesDeSemanaDe(regla) {
  const piezas = [];
  for (let i = 0; i < regla.dias; i += 1) {
    if (diaDeLaSemana(numeroDelDia(sumarDias(regla.desde, i))) % 6 !== 0) continue;
    const ultima = piezas.at(-1);
    if (ultima && ultima.x + ultima.ancho === i * regla.pxPorDia) ultima.ancho += regla.pxPorDia;
    else piezas.push({ x: i * regla.pxPorDia, ancho: regla.pxPorDia });
  }
  return piezas;
}

/** Lo que cubre cada parte de un día, en momentos de la jornada. */
const HORAS_DE_PARTE = { dia: ['09:00', '18:00'], manana: ['09:00', '14:00'], tarde: ['14:00', '18:00'] };

/**
 * Los días laborables del rango que cubren unos rangos de días (feriados o
 * días libres, ver calendario.js), cada uno con la parte que cubre y dónde va:
 * {dia, parte, x, ancho}. Los fines de semana no salen: ya se sombrean. Si dos
 * rangos cubren el mismo día, sale una vez por cada uno.
 * @param {{desde: string, hasta: string, parte: 'dia'|'manana'|'tarde'}[]} rangos
 */
export function diasCubiertosDe(rangos, regla) {
  const piezas = [];
  for (const rango of rangos ?? []) {
    const desde = mayor(rango.desde, regla.desde);
    const hasta = rango.hasta < regla.hasta ? rango.hasta : regla.hasta;
    for (let dia = desde; dia <= hasta; dia = sumarDias(dia, 1)) {
      if (diaDeLaSemana(numeroDelDia(dia)) % 6 === 0) continue;
      const [de, a] = HORAS_DE_PARTE[rango.parte];
      const x = regla.x(`${dia}T${de}`);
      piezas.push({ dia, parte: rango.parte, x, ancho: regla.x(`${dia}T${a}`) - x });
    }
  }
  return piezas;
}
