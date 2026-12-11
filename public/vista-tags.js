// Diálogo de tags: la lista de tags del documento con cuántos entregables
// llevan cada uno, y lo necesario para agregarlos, cambiarles el nombre o el
// color y eliminarlos.

import { colorSugerido, ordenarTags, usoDeTags } from '/lib/tags.js';
import { h, pintarEn } from './dom.js';

/** El último cambio rechazado. Se muestra dentro del diálogo porque este tapa los avisos normales. */
let rechazo = '';

/** El color elegido para el tag que se está por agregar, o null mientras vale el sugerido. */
let colorDelNuevo = null;

/** Deja el diálogo como recién abierto: sin rechazo a la vista y con el color sugerido. */
export function reiniciarDialogoDeTags() {
  rechazo = '';
  colorDelNuevo = null;
}

function textoDeUso(cuantos) {
  if (cuantos === 0) return 'Sin usar';
  return cuantos === 1 ? '1 entregable' : `${cuantos} entregables`;
}

// Las piezas del diálogo llevan `data-id` para que un repintado las reconozca
// aunque cambie lo que hay antes: así el campo en el que se escribe no se pierde.
export function pintarTags(cuerpo, { estado, acciones }) {
  // Se cuenta lo que se ve: con lo privado oculto, el diálogo no dice cuánto hay escondido.
  const uso = usoDeTags(estado.docALaVista);
  const tags = ordenarTags(estado.doc.tags);

  /** Anota el resultado de una acción (null o el mensaje del rechazo) y repinta. Devuelve si se aplicó. */
  const anotar = (resultado) => {
    rechazo = resultado ?? '';
    acciones.repintar();
    return rechazo === '';
  };

  const agregar = () => {
    const campo = cuerpo.querySelector('.tag-nuevo .tag-nombre');
    const color = colorDelNuevo ?? colorSugerido(estado.doc.tags);
    if (anotar(acciones.agregarTag(campo.value, color))) {
      campo.value = '';
      colorDelNuevo = null;
    }
    campo.focus();
  };

  const fila = (tag) =>
    h(
      'li',
      { dataset: { id: tag.id } },
      h('input', {
        class: 'tag-color',
        type: 'color',
        value: tag.color,
        title: 'Cambiar el color',
        'aria-label': `Color de ${tag.nombre}`,
        dataset: { foco: `tag:${tag.id}:color` },
        // `change` llega al cerrar el selector de color, con el color ya decidido.
        onchange: (evento) => anotar(acciones.cambiarTag(tag.id, { color: evento.target.value })),
      }),
      h('input', {
        class: 'tag-nombre',
        type: 'text',
        value: tag.nombre,
        'aria-label': 'Nombre',
        dataset: { foco: `tag:${tag.id}:nombre` },
        onkeydown: (evento) => {
          if (evento.key === 'Enter') evento.target.blur();
        },
        onchange: (evento) => {
          if (!anotar(acciones.cambiarTag(tag.id, { nombre: evento.target.value }))) evento.target.value = tag.nombre;
        },
      }),
      h('span', { class: 'tag-uso' }, textoDeUso(uso.get(tag.id))),
      h('button', {
        type: 'button',
        class: 'boton-fila',
        title: 'Eliminar',
        'aria-label': `Eliminar el tag ${tag.nombre}`,
        onclick: async () => anotar(await acciones.eliminarTag(tag.id)),
      }, '✕'),
    );

  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, 'Tags'),
    h(
      'p',
      { class: 'dialogo-ayuda', dataset: { id: 'ayuda' } },
      'Un tag le da su color a la fila de cada entregable que lo lleva. Cambiar su nombre o su color lo cambia en todos. Eliminarlo los deja sin tag.',
    ),
    h(
      'ul',
      { class: 'tags', dataset: { id: 'lista' } },
      tags.length === 0 ? h('li', { class: 'tags-vacio', dataset: { id: 'vacio' } }, 'Todavía no hay tags.') : tags.map(fila),
    ),
    h(
      'div',
      { class: 'tag-nuevo', dataset: { id: 'nuevo' } },
      h('input', {
        class: 'tag-color',
        type: 'color',
        value: colorDelNuevo ?? colorSugerido(estado.doc.tags),
        title: 'Color del tag nuevo',
        'aria-label': 'Color del tag nuevo',
        oninput: (evento) => {
          colorDelNuevo = evento.target.value;
        },
      }),
      h('input', {
        class: 'tag-nombre',
        type: 'text',
        placeholder: 'Nombre del tag nuevo',
        'aria-label': 'Nombre del tag nuevo',
        onkeydown: (evento) => {
          if (evento.key !== 'Enter') return;
          evento.preventDefault();
          agregar();
        },
      }),
      h('button', { type: 'button', class: 'primario', onclick: agregar }, 'Agregar'),
    ),
    h('p', { class: 'dialogo-error', role: 'alert', hidden: rechazo === '', dataset: { id: 'rechazo' } }, rechazo),
    h('div', { class: 'dialogo-botones', dataset: { id: 'botones' } }, h('button', { type: 'button', onclick: acciones.cerrarTags }, 'Cerrar')),
  );
}
