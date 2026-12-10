// Piezas de interfaz que comparten las dos vistas.

import { ancestros } from '/lib/arbol.js';
import { caminoHasta } from '/lib/camino.js';
import { estaVencida, formatoFecha, formatoFechaLargo } from '/lib/fechas.js';
import { bloquesDeNota, textoPlanoDeNota } from '/lib/notas.js';
import { ETIQUETAS } from '/lib/reglas.js';
import { formatoDias } from '/lib/sumas.js';
import { h } from './dom.js';

export const nombreDe = (entregable) => entregable.nombre.trim() || '(sin nombre)';

/** Nombres de los ancestros, de la raíz hacia abajo. */
export function rutaDe(indice, id) {
  return ancestros(indice, id)
    .reverse()
    .map((ancestro) => nombreDe(indice.porId.get(ancestro)));
}

/** El ancestro más cercano que tiene asignada la criticidad que este entregable hereda. */
export function origenDeCriticidad(indice, id, valor) {
  return ancestros(indice, id).find((ancestro) => indice.porId.get(ancestro).criticidad === valor) ?? null;
}

/** Clases que distinguen la criticidad propia (relleno) de la heredada (borde discontinuo). */
export function clasesDeCriticidad(criticidad) {
  return [`crit-${criticidad.valor ?? 'nula'}`, criticidad.origen ?? 'sin-origen'];
}

export function textoDeCriticidad(criticidad) {
  if (!criticidad.valor) return 'Sin definir';
  return criticidad.origen === 'heredada' ? `↳ ${ETIQUETAS[criticidad.valor]}` : ETIQUETAS[criticidad.valor];
}

export function tituloDeCriticidad(criticidad) {
  if (!criticidad.valor) return 'Criticidad sin definir';
  return `Criticidad ${ETIQUETAS[criticidad.valor]}, ${criticidad.origen}`;
}

/** Pastilla de solo lectura. */
export function pastillaDeCriticidad(criticidad) {
  return h(
    'span',
    { class: ['pastilla', ...clasesDeCriticidad(criticidad)], title: tituloDeCriticidad(criticidad) },
    textoDeCriticidad(criticidad),
  );
}

export function chipDeUrgencia(urgencia) {
  if (!urgencia) return null;
  return h('span', { class: ['chip', `urg-${urgencia}`], title: `Urgencia ${ETIQUETAS[urgencia]}` }, `Urg. ${ETIQUETAS[urgencia].toLowerCase()}`);
}

/**
 * Lo que se muestra de la fecha tentativa de un entregable, o null si no tiene.
 * `ahora` es un momento de `momentoLocal`.
 * @returns {{corta: string, larga: string, vencida: boolean, titulo: string}|null}
 * `corta`: "15 dic 2pm". `larga`: "martes 15 de diciembre de 2026, 2pm".
 * `vencida`: ya pasó y el entregable sigue pendiente.
 */
export function fechaQueMostrar(entregable, info, ahora) {
  const fecha = entregable.fechaTentativa;
  if (!fecha) return null;
  const larga = formatoFechaLargo(fecha);
  const vencida = info.pendiente && estaVencida(fecha, ahora);
  return { corta: formatoFecha(fecha, Number(ahora.slice(0, 4))), larga, vencida, titulo: `Fecha tentativa${vencida ? ', ya pasó' : ''}: ${larga}` };
}

/** La fecha tentativa en una marca corta, resaltada si está vencida. */
export function chipDeFecha(entregable, info, ahora) {
  const fecha = fechaQueMostrar(entregable, info, ahora);
  return fecha && h('span', { class: ['marca', 'fecha', fecha.vencida && 'vencida'], title: fecha.titulo }, fecha.corta);
}

/**
 * La nota con su formato: párrafos, negrita y viñetas (ver lib/notas.js). Se
 * arma nodo a nodo, así que el texto de la nota nunca se interpreta como HTML.
 */
export function notaConFormato(nota) {
  const texto = (partes) => partes.map((parte) => (parte.negrita ? h('strong', parte.texto) : parte.texto));
  const lista = (items) => h('ul', items.map((item) => h('li', texto(item.partes), item.hijos.length > 0 && lista(item.hijos))));
  return h(
    'div',
    { class: 'nota-formato' },
    bloquesDeNota(nota).map((bloque) =>
      bloque.tipo === 'lista' ? lista(bloque.items) : h('p', bloque.lineas.map((linea, lugar) => [lugar > 0 && h('br'), texto(linea)])),
    ),
  );
}

/** El principio de la nota, sin formato, para un texto emergente. */
export function resumenDeNota(nota, maximo = 300) {
  const plano = textoPlanoDeNota(nota);
  return plano.length > maximo ? `${plano.slice(0, maximo).trimEnd()}…` : plano;
}

/** "13 d + 1 no definida": la suma de una rama en poco espacio. */
export function sumaCorta(suma) {
  const dias = formatoDias(suma.confirmados);
  if (suma.noDefinidas === 0) return dias;
  return `${dias} + ${suma.noDefinidas} no ${suma.noDefinidas === 1 ? 'definida' : 'definidas'}`;
}

/**
 * El camino hasta terminar un entregable (ver `caminoHasta`), solo cuando dice
 * algo que su fila no dice ya: hace falta algo de fuera de él o hay hojas que
 * se esperan unas a otras. Si no, null.
 */
export function caminoQueMostrar(derivados, id) {
  if (!derivados.porId.get(id).pendiente) return null;
  const camino = caminoHasta(derivados, id);
  return camino.todo.ajenas > 0 || camino.cadena.pasos.length > 1 ? camino : null;
}

const plural = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;

/** "13 d en 4 hojas, 1 sin estimar, 1 rama con el desglose incompleto". */
export function textoDeTodo(todo) {
  return [
    `${formatoDias(todo.dias)} en ${plural(todo.hojas, 'hoja', 'hojas')}`,
    todo.sinEstimar > 0 && `${todo.sinEstimar} sin estimar`,
    todo.incompletas > 0 && `${plural(todo.incompletas, 'rama', 'ramas')} con el desglose incompleto`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** "9 d en 2 pasos, 1 sin estimar". */
export function textoDeCadena(cadena) {
  const pasos = `${formatoDias(cadena.dias)} en ${plural(cadena.pasos.length, 'paso', 'pasos')}`;
  return cadena.sinEstimar > 0 ? `${pasos}, ${cadena.sinEstimar} sin estimar` : pasos;
}

/** "Asignadas: Ana, Luis. En lo que cuelga: Marta." `personas` es el `personas` de los datos derivados; `nombres`, id → nombre. */
export function textoDePersonas(personas, nombres) {
  const lista = (ids) => ids.map((id) => nombres.get(id) ?? id).join(', ');
  return [
    personas.propias.length > 0 && `Asignadas: ${lista(personas.propias)}.`,
    personas.deAbajo.length > 0 && `En lo que cuelga: ${lista(personas.deAbajo)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** "AM" para «Ana María», "Lu" para «Luis». */
export function inicialesDe(nombre) {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return '?';
  if (palabras.length === 1) return palabras[0].slice(0, 1).toUpperCase() + palabras[0].slice(1, 2).toLowerCase();
  return (palabras[0][0] + palabras[1][0]).toUpperCase();
}

/** Como `chipsDePersonas`, en poco espacio: un círculo con las iniciales por persona y "+2" si no caben todas. */
export function inicialesDePersonas(personas, nombres, maximo = 3) {
  const todas = [...personas.propias.map((id) => [id, null]), ...personas.deAbajo.map((id) => [id, 'de-abajo'])];
  if (todas.length === 0) return null;
  const visibles = todas.length > maximo ? todas.slice(0, maximo - 1) : todas;
  return h(
    'span',
    { class: 'personas-iniciales', title: textoDePersonas(personas, nombres) },
    visibles.map(([id, clase]) => h('span', { class: ['inicial', clase] }, inicialesDe(nombres.get(id) ?? id))),
    todas.length > visibles.length && h('span', { class: 'inicial resto' }, `+${todas.length - visibles.length}`),
  );
}

/** Las personas de un entregable: con borde continuo las asignadas a él; discontinuo, las que solo están en lo que cuelga. */
export function chipsDePersonas(personas, nombres) {
  if (personas.propias.length + personas.deAbajo.length === 0) return null;
  const chip = (id, clase) => h('span', { class: ['persona', clase] }, nombres.get(id) ?? id);
  return h(
    'span',
    { class: 'personas-chips', title: textoDePersonas(personas, nombres) },
    personas.propias.map((id) => chip(id)),
    personas.deAbajo.map((id) => chip(id, 'de-abajo')),
  );
}
