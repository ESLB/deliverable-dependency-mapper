// Piezas de interfaz que comparten las dos vistas.

import { ancestros } from '/lib/arbol.js';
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

/** "13 d + 1 no definida": la suma de una rama en poco espacio. */
export function sumaCorta(suma) {
  const dias = formatoDias(suma.confirmados);
  if (suma.noDefinidas === 0) return dias;
  return `${dias} + ${suma.noDefinidas} no ${suma.noDefinidas === 1 ? 'definida' : 'definidas'}`;
}
