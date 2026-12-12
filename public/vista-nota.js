// Diálogo de la nota: un campo grande para escribirla y, al lado, cómo queda
// con su formato (ver lib/notas.js).
//
// En la página la nota se llama «Descripción». En los datos y en el código
// sigue siendo `nota`: cambiar el nombre del campo rompería los archivos guardados.

import { alternarNegrita, alternarVinetas, continuarVineta, sangrarVinetas } from '/lib/notas.js';
import { h, pintarEn } from './dom.js';
import { nombreDe, notaConFormato } from './piezas.js';

/**
 * Lleva el campo al texto y la selección de `edicion` (lo que devuelven las
 * ayudas de lib/notas.js). El cambio se hace como si se hubiera tecleado, para
 * que Ctrl+Z lo deshaga.
 * @returns {boolean} false si no había edición que aplicar
 */
function aplicar(campo, edicion) {
  if (!edicion) return false;
  const actual = campo.value;
  const { texto } = edicion;
  campo.focus();
  if (texto !== actual) {
    // Se reemplaza solo el tramo que cambia: lo que queda entre el principio y el final comunes.
    let desde = 0;
    while (desde < actual.length && desde < texto.length && actual[desde] === texto[desde]) desde += 1;
    let cola = 0;
    while (cola < actual.length - desde && cola < texto.length - desde && actual.at(-1 - cola) === texto.at(-1 - cola)) cola += 1;
    const reemplazo = texto.slice(desde, texto.length - cola);
    campo.setSelectionRange(desde, actual.length - cola);
    const tecleado = document.execCommand(reemplazo === '' ? 'delete' : 'insertText', false, reemplazo);
    if (!tecleado || campo.value !== texto) {
      // Sin esa orden del navegador se cambia el valor a mano y se avisa del cambio como lo haría el teclado.
      campo.value = texto;
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }
  campo.setSelectionRange(edicion.inicio, edicion.fin);
  return true;
}

function vistaDe(nota) {
  return nota.trim() === '' ? h('p', { class: 'nota-vista-vacia' }, 'Aquí se ve la descripción con su formato.') : notaConFormato(nota);
}

/** Pinta el diálogo de la nota del entregable `estado.notaAbierta`. */
export function pintarNota(cuerpo, { estado, acciones }) {
  const id = estado.notaAbierta;
  const entregable = estado.derivados.indice.porId.get(id);
  if (!entregable) return;

  const campo = () => cuerpo.querySelector('.nota-campo');
  const conSeleccion = (ayuda) => () => aplicar(campo(), ayuda(campo().value, campo().selectionStart, campo().selectionEnd));

  const alEscribir = (evento) => {
    // Se guarda sin repintar la página entera en cada tecla; aquí basta con actualizar cómo queda.
    acciones.actualizar(id, { nota: evento.target.value }, { silencioso: true, agrupar: `nota:${id}` });
    pintarEn(cuerpo.querySelector('.nota-vista'), vistaDe(evento.target.value));
  };

  const alPulsarTecla = (evento) => {
    const { target: area, key } = evento;
    const { value: texto, selectionStart: inicio, selectionEnd: fin } = area;
    let hecho = false;
    if ((evento.ctrlKey || evento.metaKey) && !evento.altKey && key.toLowerCase() === 'b') {
      hecho = aplicar(area, alternarNegrita(texto, inicio, fin));
    } else if (key === 'Enter' && !evento.shiftKey && !evento.ctrlKey && !evento.isComposing && inicio === fin) {
      hecho = aplicar(area, continuarVineta(texto, inicio));
    } else if (key === 'Tab' && !evento.ctrlKey && !evento.altKey && !evento.metaKey) {
      // Solo dentro de una viñeta; fuera, Tab sigue pasando al siguiente control.
      hecho = aplicar(area, sangrarVinetas(texto, inicio, fin, evento.shiftKey ? -1 : 1));
    }
    if (hecho) evento.preventDefault();
  };

  // Las piezas llevan `data-id` para que un repintado las reconozca y no cambie el campo en el que se escribe.
  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, `Descripción de «${nombreDe(entregable)}»`),
    h(
      'div',
      { class: 'nota-herramientas', dataset: { id: 'herramientas' } },
      h('button', { type: 'button', title: 'Negrita (Ctrl+B)', onclick: conSeleccion(alternarNegrita) }, h('strong', 'N'), ' Negrita'),
      h('button', { type: 'button', title: 'Poner o quitar la viñeta de las líneas seleccionadas', onclick: conSeleccion(alternarVinetas) }, '• Viñeta'),
      h('span', { class: 'ayuda' }, 'También a mano: **negrita**, y «- » al empezar la línea para una viñeta. Tab la mete un nivel; Mayús+Tab la saca.'),
    ),
    h(
      'div',
      { class: 'nota-columnas', dataset: { id: 'columnas' } },
      h('textarea', {
        class: 'nota-campo',
        value: entregable.nota,
        placeholder: 'Escribe aquí tu ayuda memoria…',
        'aria-label': 'Descripción',
        dataset: { foco: `nota:${id}` },
        oninput: alEscribir,
        onkeydown: alPulsarTecla,
      }),
      h('div', { class: 'nota-vista', 'aria-label': 'Cómo queda la descripción' }, vistaDe(entregable.nota)),
    ),
    h(
      'div',
      { class: 'dialogo-botones', dataset: { id: 'botones' } },
      h('span', { class: 'ayuda nota-guardado' }, 'Se guarda sola mientras escribes.'),
      h('button', { type: 'button', class: 'primario', onclick: acciones.cerrarNota }, 'Listo'),
    ),
  );
}
