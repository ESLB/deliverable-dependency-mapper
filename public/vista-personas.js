// Diálogo de personas: la lista de personas del documento con lo que tiene
// asignado cada una, y lo necesario para agregarlas, renombrarlas y eliminarlas.

import { cargaPorPersona, ordenarPersonas } from '/lib/personas.js';
import { formatoDias } from '/lib/sumas.js';
import { h, pintarEn } from './dom.js';

/** El último cambio rechazado. Se muestra dentro del diálogo porque este tapa los avisos normales. */
let rechazo = '';

export function limpiarErrorDePersonas() {
  rechazo = '';
}

/** "3 entregables · 5 d pendientes en 3 hojas, 1 sin estimar". */
function textoDeCarga(carga) {
  if (carga.asignaciones === 0) return 'Sin asignaciones';
  const partes = [`${carga.asignaciones} ${carga.asignaciones === 1 ? 'entregable' : 'entregables'}`];
  if (carga.hojas > 0) {
    const sinEstimar = carga.sinEstimar > 0 ? `, ${carga.sinEstimar} sin estimar` : '';
    partes.push(`${formatoDias(carga.dias)} pendientes en ${carga.hojas} ${carga.hojas === 1 ? 'hoja' : 'hojas'}${sinEstimar}`);
  }
  return partes.join(' · ');
}

// Las piezas del diálogo llevan `data-id` para que un repintado las reconozca
// aunque cambie lo que hay antes: así el campo en el que se escribe no se pierde.
export function pintarPersonas(cuerpo, { estado, acciones }) {
  const carga = cargaPorPersona(estado.docALaVista, estado.derivados);
  const personas = ordenarPersonas(estado.doc.personas);

  /** Anota el resultado de una acción (null o el mensaje del rechazo) y repinta. Devuelve si se aplicó. */
  const anotar = (resultado) => {
    rechazo = resultado ?? '';
    acciones.repintar();
    return rechazo === '';
  };

  const agregar = () => {
    const campo = cuerpo.querySelector('.persona-nueva input');
    if (anotar(acciones.agregarPersona(campo.value))) campo.value = '';
    campo.focus();
  };

  const fila = (persona) =>
    h(
      'li',
      { dataset: { id: persona.id } },
      h('input', {
        class: 'persona-nombre',
        type: 'text',
        value: persona.nombre,
        'aria-label': 'Nombre',
        dataset: { foco: `persona:${persona.id}` },
        onkeydown: (evento) => {
          if (evento.key === 'Enter') evento.target.blur();
        },
        onchange: (evento) => {
          if (!anotar(acciones.renombrarPersona(persona.id, evento.target.value))) evento.target.value = persona.nombre;
        },
      }),
      h('span', { class: 'persona-carga' }, textoDeCarga(carga.get(persona.id))),
      h('button', {
        type: 'button',
        class: 'boton-fila',
        title: 'Cerrar y ver solo lo asignado a esta persona',
        disabled: carga.get(persona.id).asignaciones === 0,
        onclick: () => acciones.verPersona(persona.id),
      }, 'Ver'),
      h('button', {
        type: 'button',
        class: 'boton-fila',
        title: 'Eliminar',
        'aria-label': `Eliminar a ${persona.nombre}`,
        onclick: async () => anotar(await acciones.eliminarPersona(persona.id)),
      }, '✕'),
    );

  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, 'Personas'),
    h(
      'p',
      { class: 'dialogo-ayuda', dataset: { id: 'ayuda' } },
      'Cambiar un nombre lo cambia en todos los entregables. Eliminar a una persona la quita de todo lo que tenía asignado.',
    ),
    h(
      'ul',
      { class: 'personas', dataset: { id: 'lista' } },
      personas.length === 0 ? h('li', { class: 'personas-vacio', dataset: { id: 'vacio' } }, 'Todavía no hay personas.') : personas.map(fila),
    ),
    h(
      'div',
      { class: 'persona-nueva', dataset: { id: 'nueva' } },
      h('input', {
        type: 'text',
        placeholder: 'Nombre de la persona nueva',
        'aria-label': 'Nombre de la persona nueva',
        onkeydown: (evento) => {
          if (evento.key !== 'Enter') return;
          evento.preventDefault();
          agregar();
        },
      }),
      h('button', { type: 'button', class: 'primario', onclick: agregar }, 'Agregar'),
    ),
    h('p', { class: 'dialogo-error', role: 'alert', hidden: rechazo === '', dataset: { id: 'rechazo' } }, rechazo),
    h('div', { class: 'dialogo-botones', dataset: { id: 'botones' } }, h('button', { type: 'button', onclick: acciones.cerrarPersonas }, 'Cerrar')),
  );
}
