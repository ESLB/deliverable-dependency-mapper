// Diálogo de tags: la lista de tags del documento con cuántos entregables
// llevan cada uno, y lo necesario para agregarlos, cambiarles el nombre o el
// color y eliminarlos.

import { COLORES_SUGERIDOS, PALETA, colorSugerido, ordenarTags, usoDeTags } from '/lib/tags.js';
import { h, pintarEn } from './dom.js';

/** El último cambio rechazado. Se muestra dentro del diálogo porque este tapa los avisos normales. */
let rechazo = '';

/** El color elegido para el tag que se está por agregar, o null mientras vale el sugerido. */
let colorDelNuevo = null;

/** Con qué clave se nombra aquí al tag que se está por agregar. Los ids de los tags no pueden estar vacíos. */
const DEL_NUEVO = '';

/** De qué tag está abierta la paleta de colores: su id, `DEL_NUEVO` o null si está cerrada. */
let paletaAbierta = null;

/** Deja el diálogo como recién abierto: sin rechazo a la vista, con el color sugerido y la paleta cerrada. */
export function reiniciarDialogoDeTags() {
  rechazo = '';
  colorDelNuevo = null;
  paletaAbierta = null;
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

  const colorParaElNuevo = colorDelNuevo ?? colorSugerido(estado.doc.tags);

  const agregar = () => {
    const campo = cuerpo.querySelector('.tag-nuevo .tag-nombre');
    if (anotar(acciones.agregarTag(campo.value, colorParaElNuevo))) {
      campo.value = '';
      colorDelNuevo = null;
    }
    campo.focus();
  };

  /** El cuadrado con el color de ahora. Al pulsarlo abre o cierra la paleta de ese tag; `clave` es su id o `DEL_NUEVO`. */
  const muestra = (clave, color, rotulo) =>
    h('button', {
      type: 'button',
      class: 'tag-color',
      style: { '--tag': color },
      title: 'Elegir el color',
      'aria-label': rotulo,
      'aria-expanded': String(paletaAbierta === clave),
      dataset: { foco: `tag:${clave}:color` },
      onclick: () => {
        paletaAbierta = paletaAbierta === clave ? null : clave;
        acciones.repintar();
      },
    });

  /** La paleta de un tag, o null si no es la abierta: un cuadrado por color predefinido y uno más para elegir cualquier otro. */
  const paleta = (clave, color, alElegir) => {
    if (paletaAbierta !== clave) return null;
    const esOtro = !COLORES_SUGERIDOS.includes(color);
    const elegir = (elegido) => {
      paletaAbierta = null;
      // La paleta se va a cerrar: el foco vuelve al cuadrado que la abrió.
      cuerpo.querySelector(`[data-foco="${CSS.escape(`tag:${clave}:color`)}"]`)?.focus();
      alElegir(elegido);
    };
    return h(
      'div',
      { class: 'paleta', role: 'group', 'aria-label': 'Colores' },
      PALETA.map((opcion) =>
        h('button', {
          type: 'button',
          class: 'paleta-color',
          style: { '--tag': opcion.color },
          title: opcion.nombre,
          'aria-label': opcion.nombre,
          'aria-pressed': String(opcion.color === color),
          dataset: { color: opcion.color },
          onclick: () => elegir(opcion.color),
        }),
      ),
      h(
        'label',
        { class: ['paleta-color', 'paleta-otro', esOtro && 'elegido'], style: esOtro && { '--tag': color }, title: 'Otro color…' },
        // `change` llega al cerrar el selector de color del navegador, con el color ya decidido.
        h('input', { type: 'color', value: color, 'aria-label': 'Otro color', onchange: (evento) => elegir(evento.target.value) }),
      ),
    );
  };

  const fila = (tag) =>
    h(
      'li',
      { dataset: { id: tag.id } },
      muestra(tag.id, tag.color, `Color de ${tag.nombre}`),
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
      paleta(tag.id, tag.color, (color) => anotar(acciones.cambiarTag(tag.id, { color }))),
    );

  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, 'Tags'),
    h(
      'p',
      { class: 'dialogo-ayuda', dataset: { id: 'ayuda' } },
      'Un tag le da su color a la fila de cada entregable que lo lleva. Cambiar su nombre o su color (pulsa su cuadrado) lo cambia en todos. Eliminarlo los deja sin tag.',
    ),
    h(
      'ul',
      { class: 'tags', dataset: { id: 'lista' } },
      tags.length === 0 ? h('li', { class: 'tags-vacio', dataset: { id: 'vacio' } }, 'Todavía no hay tags.') : tags.map(fila),
    ),
    h(
      'div',
      { class: 'tag-nuevo', dataset: { id: 'nuevo' } },
      muestra(DEL_NUEVO, colorParaElNuevo, 'Color del tag nuevo'),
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
      paleta(DEL_NUEVO, colorParaElNuevo, (color) => {
        colorDelNuevo = color;
        acciones.repintar();
      }),
    ),
    h('p', { class: 'dialogo-error', role: 'alert', hidden: rechazo === '', dataset: { id: 'rechazo' } }, rechazo),
    h('div', { class: 'dialogo-botones', dataset: { id: 'botones' } }, h('button', { type: 'button', onclick: acciones.cerrarTags }, 'Cerrar')),
  );
}
