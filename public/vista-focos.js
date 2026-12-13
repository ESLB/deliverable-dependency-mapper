// Diálogo de focos: la lista de focos del documento con cuánto tiene marcado
// cada uno, y lo necesario para agregarlos, renombrarlos y eliminarlos. Se abre
// desde el menú del foco, en la barra.

import { marcados } from '/lib/filtros.js';
import { h, pintarEn } from './dom.js';

/** El último cambio rechazado. Se muestra dentro del diálogo porque este tapa los avisos normales. */
let rechazo = '';

export function limpiarErrorDeFocos() {
  rechazo = '';
}

// Las piezas del diálogo llevan `data-id` para que un repintado las reconozca
// aunque cambie lo que hay antes: así el campo en el que se escribe no se pierde.
export function pintarFocos(cuerpo, { estado, acciones }) {
  const { focos } = estado.doc;
  const unoSolo = focos.length === 1;

  /** Anota el resultado de una acción (null o el mensaje del rechazo) y repinta. Devuelve si se aplicó. */
  const anotar = (resultado) => {
    rechazo = resultado ?? '';
    acciones.repintar();
    return rechazo === '';
  };

  const agregar = () => {
    const campo = cuerpo.querySelector('.persona-nueva input');
    if (anotar(acciones.agregarFoco(campo.value))) campo.value = '';
    campo.focus();
  };

  const fila = (foco) => {
    // Lo marcado a la vista: lo privado oculto no cuenta, como en el botón del foco.
    const cuantos = marcados(estado.derivados.indice, foco.id).length;
    const activo = foco.id === estado.ui.focoActivo;
    return h(
      'li',
      { dataset: { id: foco.id } },
      h('input', {
        class: 'persona-nombre',
        type: 'text',
        value: foco.nombre,
        title: foco.nombre,
        'aria-label': 'Nombre',
        dataset: { foco: `foco:${foco.id}` },
        onkeydown: (evento) => {
          if (evento.key === 'Enter') evento.target.blur();
        },
        onchange: (evento) => {
          if (!anotar(acciones.renombrarFoco(foco.id, evento.target.value))) evento.target.value = foco.nombre;
        },
      }),
      h('span', { class: 'persona-carga' }, cuantos === 0 ? 'Sin marcas' : `${cuantos} ${cuantos === 1 ? 'entregable' : 'entregables'}`, activo && ' · el activo'),
      h('button', {
        type: 'button',
        class: 'boton-fila',
        title: unoSolo ? 'Es el único: siempre hay un foco.' : 'Eliminar. Lo marcado en él deja de estarlo; los entregables no cambian.',
        'aria-label': `Eliminar el foco ${foco.nombre}`,
        disabled: unoSolo,
        onclick: () => anotar(acciones.eliminarFoco(foco.id)),
      }, '✕'),
    );
  };

  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, 'Focos'),
    h(
      'p',
      { class: 'dialogo-ayuda', dataset: { id: 'ayuda' } },
      'Cada foco agrupa lo que marcas para un momento: quién lo pide, para qué es. Un entregable puede estar en varios. Lo que marcas va al foco activo. Eliminar un foco solo quita sus marcas.',
    ),
    h('ul', { class: 'personas', dataset: { id: 'lista' } }, focos.map(fila)),
    h(
      'div',
      { class: 'persona-nueva', dataset: { id: 'nueva' } },
      h('input', {
        type: 'text',
        placeholder: 'Nombre del foco nuevo',
        'aria-label': 'Nombre del foco nuevo',
        onkeydown: (evento) => {
          if (evento.key !== 'Enter') return;
          evento.preventDefault();
          agregar();
        },
      }),
      h('button', { type: 'button', class: 'primario', title: 'Lo crea y pasa a ser el activo', onclick: agregar }, 'Agregar'),
    ),
    h('p', { class: 'dialogo-error', role: 'alert', hidden: rechazo === '', dataset: { id: 'rechazo' } }, rechazo),
    h('div', { class: 'dialogo-botones', dataset: { id: 'botones' } }, h('button', { type: 'button', onclick: acciones.cerrarFocos }, 'Cerrar')),
  );
}
