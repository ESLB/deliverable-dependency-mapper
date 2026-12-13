// Qué filas tiene el Gantt y qué dice cada barra al pasar por encima. Módulo
// puro: recibe el programa ya hecho (ver `programar` en gantt.js) y no lo cambia.

import { ETIQUETA_DE_PARTE, habilesEntre } from './calendario.js';
import { FIN_DE_JORNADA, INICIO_DE_JORNADA, formatoDia } from './fechas.js';
import { ETIQUETA_DE_TAMANO } from './reglas.js';

const nombreDe = (entregable) => `«${entregable.nombre.trim() || '(sin nombre)'}»`;

// ---------------------------------------------------------------------------
// Filas
// ---------------------------------------------------------------------------

/**
 * Las filas de «Por entregable»: las mismas que se ven en Gestión, en su
 * orden y con su plegado, pero solo lo pendiente (lo que tiene barra).
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {{porId: Map<string, object>}} programa
 * @param {{visibles: Set<string>, colapsados: Set<string>, filtroActivo: boolean, conBarra: Set<string>}} vista
 * `visibles`: lo que dejan ver los filtros (ver `filtrar`). Con `filtroActivo`
 * no se pliega nada, como en Gestión. `conBarra`: raíces con la barra de grupo
 * encima (ver `raicesConBarraEncima`).
 * @returns {{id: string, nivel: number, plegable: boolean, plegado: boolean, separador: boolean}[]}
 * `plegable`: es una rama con algo pendiente a la vista debajo.
 */
export function filasPorEntregable(derivados, programa, { visibles, colapsados, filtroActivo, conBarra }) {
  const { indice, porId } = derivados;
  const seVe = (id) => visibles.has(id) && programa.porId.has(id);
  const filas = [];
  const recorrer = (id) => {
    if (!seVe(id)) return;
    const hijos = indice.hijos.get(id).filter(seVe);
    const plegado = !filtroActivo && colapsados.has(id);
    filas.push({ id, nivel: porId.get(id).profundidad, plegable: hijos.length > 0, plegado: plegado && hijos.length > 0, separador: conBarra.has(id) });
    if (!plegado) hijos.forEach(recorrer);
  };
  indice.hijos.get(null).forEach(recorrer);
  return filas;
}

/**
 * Los grupos de «Por persona»: uno por persona, en el orden que llegan, y
 * «Sin asignar» al final. En cada uno, sus hojas pendientes ordenadas por
 * inicio (a igualdad, en el orden del árbol). Una hoja con dos personas sale
 * en las dos. Cuenta solo quien está asignado a la propia hoja: las personas
 * no se heredan. Los grupos sin hojas no salen.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {ReturnType<import('./gantt.js').programar>} programa
 * @param {{personas: {id: string, nombre: string}[], coincidencias: Set<string>, persona: string}} vista
 * `personas`: ya ordenadas. `coincidencias`: lo que cumple los filtros (ver
 * `filtrar`). `persona`: la del filtro de persona, o '' para todas.
 * @returns {{persona: string|null, nombre: string, hojas: string[], cruces: number}[]}
 * `persona`: su id, o null en «Sin asignar». `cruces`: los de esa persona (ver `programar`).
 */
export function gruposPorPersona(derivados, programa, { personas, coincidencias, persona }) {
  const { indice, porId } = derivados;
  const lugar = new Map([...programa.porId.keys()].map((id, i) => [id, i]));
  const hojas = [...programa.porId.keys()].filter((id) => porId.get(id).esHoja && coincidencias.has(id));
  const porInicio = (a, b) => {
    const [x, y] = [programa.porId.get(a).inicio, programa.porId.get(b).inicio];
    return x < y ? -1 : x > y ? 1 : lugar.get(a) - lugar.get(b);
  };
  const grupos = personas
    .filter((p) => persona === '' || p.id === persona)
    .map((p) => ({ persona: p.id, nombre: p.nombre, hojas: hojas.filter((id) => indice.porId.get(id).asignados.includes(p.id)), cruces: programa.crucesPorPersona.get(p.id)?.length ?? 0 }));
  if (persona === '') grupos.push({ persona: null, nombre: 'Sin asignar', hojas: hojas.filter((id) => indice.porId.get(id).asignados.length === 0), cruces: 0 });
  return grupos.filter((g) => g.hojas.length > 0).map((g) => ({ ...g, hojas: g.hojas.sort(porInicio) }));
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

const minutosDe = (momento) => Number(momento.slice(11, 13)) * 60 + Number(momento.slice(14, 16));

/** "9am", "2pm", "6pm"; "11:15am" si no es en punto. */
export function textoDeHora(minutos) {
  const hora = Math.floor(minutos / 60);
  const resto = minutos % 60;
  const doce = hora % 12 === 0 ? 12 : hora % 12;
  return `${doce}${resto === 0 ? '' : `:${String(resto).padStart(2, '0')}`}${hora < 12 ? 'am' : 'pm'}`;
}

/** "lun 14 dic" y, si la hora no es `sobra`, "lun 14 dic 2pm". Con año si no es `anioActual`. */
function diaYHora(momento, anioActual, sobra) {
  const dia = formatoDia(momento, anioActual);
  return minutosDe(momento) === sobra ? dia : `${dia} ${textoDeHora(minutosDe(momento))}`;
}

/**
 * Cuándo va algo, de un momento a otro: "lun 14 dic → jue 24 dic". La hora
 * solo se dice si aporta: al empezar si no es a las 9am y al terminar si no es
 * a las 6pm. En un mismo día, "lun 14 dic" o "lun 14 dic, 2pm → 6pm"; sin
 * largo, solo el día (y la hora si no es a las 9am).
 */
export function textoDeTramo(inicio, fin, anioActual) {
  if (inicio === fin) return diaYHora(inicio, anioActual, INICIO_DE_JORNADA);
  if (inicio.slice(0, 10) === fin.slice(0, 10)) {
    const dia = formatoDia(inicio, anioActual);
    const entero = minutosDe(inicio) <= INICIO_DE_JORNADA && minutosDe(fin) >= FIN_DE_JORNADA;
    return entero ? dia : `${dia}, ${textoDeHora(minutosDe(inicio))} → ${textoDeHora(minutosDe(fin))}`;
  }
  return `${diaYHora(inicio, anioActual, INICIO_DE_JORNADA)} → ${diaYHora(fin, anioActual, FIN_DE_JORNADA)}`;
}

/** "1 día hábil", "6 días hábiles", "0,5 días hábiles". */
export function textoDeHabiles(dias) {
  const numero = String(Math.round(dias * 100) / 100).replace('.', ',');
  return dias === 1 ? '1 día hábil' : `${numero} días hábiles`;
}

/** "≈ 1 mes": lo que dice un tamaño, sin su nombre. */
export function aproximadoDe(tamano) {
  return /\((.*)\)/.exec(ETIQUETA_DE_TAMANO[tamano])[1];
}

/** "mié 31 mar 6pm": una fecha tentativa, siempre con su hora. */
const textoDeFecha = (fecha, anioActual) => `${formatoDia(fecha, anioActual)} ${textoDeHora(minutosDe(fecha))}`;

/** Lo que se dice junto a la barra de un descuadre, en corto. */
export const ETIQUETA_DE_DESCUADRE = {
  'no-cabe': 'no cabe en su tamaño',
  'arranca-tarde': 'empieza tarde',
  'pasa-su-fecha': 'pasa de su fecha',
};

/**
 * Por qué algo empieza cuando empieza, en una frase, o null si empieza en
 * cuanto puede. Ver `MotivoDeInicio` en gantt.js.
 * @param {import('./gantt.js').MotivoDeInicio|null} motivo
 */
export function textoDeMotivo(motivo, id, indice, anioActual) {
  if (!motivo) return null;
  const de = indice.porId.get(motivo.de);
  if (motivo.causa === 'espera') return `Empieza ahí porque espera a ${nombreDe(de)}.`;
  if (motivo.causa === 'fila') return `Empieza ahí porque hace fila detrás de ${nombreDe(de)}.`;
  const dia = formatoDia(`${de.inicio}T09:00`, anioActual);
  return motivo.de === id ? `No empieza antes del ${dia}: es su inicio.` : `No empieza antes del ${dia}: es el inicio de ${nombreDe(de)}.`;
}

/**
 * Un descuadre explicado en una frase. Ver `Descuadre` en gantt.js.
 * @param {import('./gantt.js').Descuadre} descuadre
 */
export function textoDeDescuadre(descuadre, indice, anioActual) {
  if (descuadre.tipo === 'no-cabe') {
    return `No cabe en su tamaño (${aproximadoDe(descuadre.tamano)}): por él terminaría el ${formatoDia(descuadre.finEsperado, anioActual)}, pero lo que cuelga de él termina el ${formatoDia(descuadre.finDeHijos, anioActual)}.`;
  }
  if (descuadre.tipo === 'pasa-su-fecha') {
    return `Pasa de su fecha: termina el ${formatoDia(descuadre.fin, anioActual)} y su fecha tentativa es el ${textoDeFecha(descuadre.fecha, anioActual)}.`;
  }
  const de = nombreDe(indice.porId.get(descuadre.de));
  const porque = { espera: `espera a ${de}`, fila: `hace fila detrás de ${de}`, inicio: `manda el inicio de ${de}, que es posterior` }[descuadre.causa];
  return `Empieza tarde: su inicio es el ${formatoDia(`${descuadre.inicio}T09:00`, anioActual)}, pero empieza el ${formatoDia(descuadre.empieza, anioActual)} porque ${porque}.`;
}

/**
 * Un cruce de una hoja con otra, en una frase: "Se cruza con «Y» (Ana) del
 * lun 14 dic al mar 15 dic". Ver `Cruce` en gantt.js.
 * @param {(persona: string) => string} nombreDePersona
 */
export function textoDeCruce(cruce, id, indice, nombreDePersona, anioActual) {
  const otra = nombreDe(indice.porId.get(cruce.hojas.find((hoja) => hoja !== id) ?? id));
  const cuando =
    cruce.desde.slice(0, 10) === cruce.hasta.slice(0, 10)
      ? `el ${textoDeTramo(cruce.desde, cruce.hasta, anioActual)}`
      : `del ${diaYHora(cruce.desde, anioActual, INICIO_DE_JORNADA)} al ${diaYHora(cruce.hasta, anioActual, FIN_DE_JORNADA)}`;
  return `Se cruza con ${otra} (${nombreDePersona(cruce.persona)}) ${cuando}.`;
}

/** Cuántos cruces se cuentan uno a uno en el globo: con todo en paralelo puede haber decenas, y el globo no cabría. */
export const CRUCES_EN_EL_GLOBO = 3;

/**
 * Lo que dice el globo de una barra: el nombre como título y una línea por
 * cosa; las de los descuadres y los cruces van marcadas como `alerta`. De
 * los cruces se cuentan los primeros (`CRUCES_EN_EL_GLOBO`) y cuántos más hay.
 *
 * @param {{
 *   id: string,
 *   barra: import('./gantt.js').Barra,
 *   derivados: ReturnType<import('./sumas.js').derivar>,
 *   cruces?: import('./gantt.js').Cruce[],
 *   calendario: ReturnType<import('./calendario.js').calendarioDe>,
 *   nombreDePersona: (persona: string) => string,
 *   anioActual: number,
 * }} datos
 * @returns {{titulo: string, lineas: {texto: string, alerta?: boolean}[]}}
 */
export function globoDeBarra({ id, barra, derivados, cruces = [], calendario, nombreDePersona, anioActual }) {
  const { indice, porId } = derivados;
  const e = indice.porId.get(id);
  const { personas } = porId.get(id);
  const lineas = [];
  const linea = (texto, alerta = false) => texto && lineas.push(alerta ? { texto, alerta } : { texto });

  const sinLargo = barra.inicio === barra.fin;
  linea(sinLargo ? `Empezaría el ${textoDeTramo(barra.inicio, barra.fin, anioActual)}.` : `${textoDeTramo(barra.inicio, barra.fin, anioActual)}.`);
  if (barra.tipo === 'definida') linea(`${textoDeHabiles(barra.dias)}.`);
  else if (barra.tipo === 'estimada') linea(`Estimado por su tamaño (${aproximadoDe(e.tamano)}): no es una fecha.`);
  else if (barra.tipo === 'sin-definir') linea('Sin días ni tamaño: no se sabe cuánto dura.');
  else {
    if (!sinLargo) linea(`${textoDeHabiles(habilesEntre(barra.inicio, barra.fin, { calendario }))} de principio a fin.`);
    if (barra.estimadoDesde) linea(`Desde el ${formatoDia(barra.estimadoDesde, anioActual)}, estimado por su tamaño (${aproximadoDe(e.tamano)}): no es una fecha.`);
  }
  const lista = (ids) => ids.map(nombreDePersona).join(', ');
  if (personas.propias.length > 0) linea(`${personas.propias.length === 1 ? 'Persona' : 'Personas'}: ${lista(personas.propias)}.`);
  if (personas.deAbajo.length > 0) linea(`En lo que cuelga: ${lista(personas.deAbajo)}.`);
  linea(textoDeMotivo(barra.motivoDeInicio, id, indice, anioActual));
  if (e.fechaTentativa) linea(`Fecha tentativa: ${textoDeFecha(e.fechaTentativa, anioActual)}.`);
  for (const descuadre of barra.descuadres) linea(textoDeDescuadre(descuadre, indice, anioActual), true);
  for (const cruce of cruces.slice(0, CRUCES_EN_EL_GLOBO)) linea(textoDeCruce(cruce, id, indice, nombreDePersona, anioActual), true);
  const resto = cruces.length - CRUCES_EN_EL_GLOBO;
  if (resto > 0) linea(resto === 1 ? 'Y se cruza con otra más.' : `Y se cruza con ${resto} más.`, true);
  return { titulo: e.nombre.trim() || '(sin nombre)', lineas };
}

/** "Feriado: vie 25 dic" o "Día libre de Ana: lun 4 ene · mañana". */
export function textoDeDiaCubierto(que, dia, parte, anioActual) {
  return `${que}: ${formatoDia(`${dia}T09:00`, anioActual)}${parte === 'dia' ? '' : ` · ${ETIQUETA_DE_PARTE[parte].toLowerCase()}`}`;
}
