// Diálogo de prioridades: lo marcado en el foco activo, en su orden de
// prioridad, con lo que necesita antes y lo que incluye, para reordenarlo y
// copiarlo en Markdown. Se abre desde el menú del foco, en la barra. Lo que
// enseña sale de lib/prioridades.js, igual que lo que copia: aquí solo se pinta.

import { datosDeLaPrioridad, prioridadesDelFoco, textoDeRuta } from '/lib/prioridades.js';
import { h, pintarEn } from './dom.js';
import { MARCA_DE_FOCO, focoActivo } from './piezas.js';

/** " — Ana — 15 dic 6pm": lo que sigue al nombre en una línea, o '' si no tiene ni responsables ni fecha. */
const restoDeLinea = (linea) => [linea.responsables.join(', '), linea.fecha].filter(Boolean).map((parte) => ` — ${parte}`).join('');

function linea(datos, atributos = {}) {
  return h('li', atributos, datos.nombre, restoDeLinea(datos) && h('span', { class: 'prioridad-resto' }, restoDeLinea(datos)));
}

/**
 * Alt+↑/↓ sube o baja el enfocado, como mover una fila en Gestión; ↑ y ↓ solos
 * pasan al de arriba o al de abajo.
 */
function teclaEnPrioridad(evento, id, acciones) {
  if (evento.key !== 'ArrowUp' && evento.key !== 'ArrowDown') return;
  if (evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
  evento.preventDefault();
  const delta = evento.key === 'ArrowUp' ? -1 : 1;
  if (evento.altKey) {
    acciones.moverPrioridad(id, delta);
    return;
  }
  const actual = evento.currentTarget;
  (delta < 0 ? actual.previousElementSibling : actual.nextElementSibling)?.focus();
}

export function pintarPrioridades(cuerpo, { estado, acciones }) {
  const foco = focoActivo(estado);
  const prioridades = prioridadesDelFoco(estado.derivados, foco, { nombresDePersonas: estado.nombresDePersonas, ahora: estado.ahora });
  const bloqueado = Boolean(estado.bloqueo);

  const enfocado = (prioridad, lugar) => {
    const datos = datosDeLaPrioridad(prioridad);
    const ruta = textoDeRuta(prioridad);
    const boton = (texto, delta, titulo, deshabilitado) =>
      h('button', { type: 'button', class: 'boton-orden', title: titulo, 'aria-label': `${titulo}: ${prioridad.nombre}`, disabled: deshabilitado || bloqueado, onclick: () => acciones.moverPrioridad(prioridad.id, delta) }, texto);
    return h(
      'li',
      {
        class: ['prioridad', prioridad.situacion !== 'pendiente' && prioridad.situacion],
        tabindex: '0',
        'aria-label': `#${prioridad.numero} ${prioridad.nombre}${ruta ? `, en ${ruta}` : ''}${datos ? `, ${datos}` : ''}`,
        dataset: { id: prioridad.id, foco: `prioridad:${prioridad.id}` },
        onkeydown: (evento) => teclaEnPrioridad(evento, prioridad.id, acciones),
      },
      h(
        'div',
        { class: 'prioridad-cabecera' },
        h('span', { class: 'prioridad-numero' }, `#${prioridad.numero}`),
        // Debajo del nombre, la ruta de la que cuelga (nada en una raíz) y luego responsables y fecha.
        h(
          'div',
          { class: 'prioridad-textos' },
          h('span', { class: 'prioridad-nombre' }, prioridad.nombre),
          ruta && h('span', { class: 'prioridad-ruta' }, ruta),
          datos && h('span', { class: 'prioridad-datos' }, datos),
        ),
        h(
          'span',
          { class: 'prioridad-botones' },
          boton('↑', -1, 'Subir (Alt+↑)', lugar === 0),
          boton('↓', 1, 'Bajar (Alt+↓)', lugar === prioridades.length - 1),
        ),
      ),
      prioridad.necesitaAntes.length > 0 &&
        h('div', { class: 'prioridad-bloque' }, h('h3', 'Necesita antes'), h('ol', prioridad.necesitaAntes.map((antes) => linea(antes)))),
      prioridad.incluye.length > 0 &&
        h('div', { class: 'prioridad-bloque' }, h('h3', 'Incluye'), h('ul', prioridad.incluye.map((dentro) => linea(dentro, { style: { '--nivel': String(dentro.nivel) } })))),
    );
  };

  pintarEn(
    cuerpo,
    h('h2', { id: 'prioridades-titulo', dataset: { id: 'titulo' } }, `Prioridades de «${foco.nombre}»`),
    prioridades.length === 0
      ? h('p', { class: 'prioridades-vacio', dataset: { id: 'vacio' } }, `No hay nada marcado en «${foco.nombre}»: márcalo con ${MARCA_DE_FOCO.sin} en su fila o con Ctrl+.`)
      : [
          h(
            'p',
            { class: 'dialogo-ayuda', dataset: { id: 'ayuda' } },
            'Del primero al último. Se reordena con ↑ y ↓ o con Alt+↑/↓; el orden solo informa: no cambia fechas ni el árbol.',
          ),
          h('ol', { class: 'prioridades', dataset: { id: 'lista' } }, prioridades.map(enfocado)),
        ],
    h(
      'div',
      { class: 'dialogo-botones', dataset: { id: 'botones' } },
      prioridades.length > 0 &&
        h('button', { type: 'button', title: 'Copia esta lista al portapapeles, en Markdown, para pegarla donde quieras', dataset: { id: 'copiar' }, onclick: () => acciones.copiarPrioridades() }, 'Copiar en Markdown'),
      h('button', { type: 'button', dataset: { id: 'cerrar' }, onclick: acciones.cerrarPrioridades }, 'Cerrar'),
    ),
  );
}
