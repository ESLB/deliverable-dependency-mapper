// Diálogo del calendario: los feriados, que no se trabajan para nadie, y los
// días libres de cada persona, con lo necesario para anotarlos y quitarlos.
// Cómo cuentan está en lib/calendario.js.

import { ETIQUETA_DE_PARTE, PARTES } from '/lib/calendario.js';
import { formatoDeDias } from '/lib/fechas.js';
import { ordenarPersonas } from '/lib/personas.js';
import { h, pintarEn } from './dom.js';

/** El último cambio rechazado. Se muestra dentro del diálogo porque este tapa los avisos normales. */
let rechazo = '';

/** De quién se ven los días libres: el id de una persona, o null para la primera. */
let personaElegida = null;

const borradorVacio = () => ({ desde: '', hasta: '', parte: 'dia' });

/**
 * Lo escrito en cada formulario para agregar, por clave ('feriado' o 'libre').
 * Vive aquí y no solo en los campos porque un repintado (el de un rechazo, por
 * ejemplo) los devuelve al valor con el que se pintan: así no se pierde.
 */
let borradores = { feriado: borradorVacio(), libre: borradorVacio() };

/** Deja el diálogo como recién abierto: sin rechazo a la vista, con los formularios vacíos y la primera persona. */
export function reiniciarDialogoDeCalendario() {
  rechazo = '';
  personaElegida = null;
  borradores = { feriado: borradorVacio(), libre: borradorVacio() };
}

/** "vie 25 dic" o "lun 1 – vie 19 feb · mañana": el día entero no se dice. */
function textoDeRango(rango, anioActual) {
  const dias = formatoDeDias(rango.desde, rango.hasta, anioActual);
  return rango.parte === 'dia' ? dias : `${dias} · ${ETIQUETA_DE_PARTE[rango.parte].toLowerCase()}`;
}

const claveDeRango = (rango) => `${rango.desde}|${rango.hasta}|${rango.parte}`;

// Las piezas del diálogo llevan `data-id` para que un repintado las reconozca
// aunque cambie lo que hay antes: así el campo en el que se escribe no se pierde.
export function pintarCalendario(cuerpo, { estado, acciones }) {
  const hoy = estado.ahora.slice(0, 10);
  const anioActual = Number(hoy.slice(0, 4));
  const personas = ordenarPersonas(estado.doc.personas);
  const persona = personas.find((p) => p.id === personaElegida) ?? personas[0] ?? null;

  /** Anota el resultado de una acción (null o el mensaje del rechazo) y repinta. Devuelve si se aplicó. */
  const anotar = (resultado) => {
    rechazo = resultado ?? '';
    acciones.repintar();
    return rechazo === '';
  };

  /** El primer campo de un formulario, para dejar ahí el foco tras agregar o quitar. */
  const enfocarDesde = (clave) => cuerpo.querySelector(`[data-foco="calendario:${clave}:desde"]`)?.focus();

  /**
   * La lista de rangos, de lo más cercano a lo más lejano. Lo que ya pasó va
   * al final y atenuado: no se borra solo, por si se quiere consultar.
   */
  const lista = (clave, rangos, alQuitar, vacio) => {
    const vigentes = rangos.filter((r) => r.hasta >= hoy);
    const pasados = rangos.filter((r) => r.hasta < hoy);
    return h(
      'ul',
      { class: 'rangos', dataset: { id: `lista-${clave}` } },
      rangos.length === 0
        ? h('li', { class: 'rangos-vacio', dataset: { id: 'vacio' } }, vacio)
        : [...vigentes, ...pasados].map((rango) => {
            const texto = textoDeRango(rango, anioActual);
            const pasado = rango.hasta < hoy;
            return h(
              'li',
              { class: pasado && 'pasado', title: pasado ? 'Ya pasó' : null, dataset: { id: claveDeRango(rango) } },
              h('span', { class: 'rango-texto' }, texto),
              h('button', {
                type: 'button',
                class: 'boton-fila',
                title: 'Quitar',
                'aria-label': `Quitar ${texto}`,
                onclick: () => {
                  if (anotar(alQuitar(rango))) enfocarDesde(clave);
                },
              }, '✕'),
            );
          }),
    );
  };

  /** Los campos para agregar un rango: desde, hasta (vacío es el mismo día) y la parte del día. */
  const formulario = (clave, alAgregar) => {
    const borrador = borradores[clave];
    const agregar = () => {
      if (borrador.desde === '') {
        anotar('Elige el primer día en «Desde».');
        enfocarDesde(clave);
        return;
      }
      const rango = { desde: borrador.desde, hasta: borrador.hasta || borrador.desde, parte: borrador.parte };
      if (anotar(alAgregar(rango))) {
        borradores[clave] = borradorVacio();
        // El repintado no toca el campo que tiene el foco (ver dom.js): se vacían aquí.
        for (const campo of cuerpo.querySelectorAll(`[data-id="nuevo-${clave}"] input`)) campo.value = '';
        cuerpo.querySelector(`[data-id="nuevo-${clave}"] select`).value = 'dia';
      }
      enfocarDesde(clave);
    };
    const alPulsarIntro = (evento) => {
      if (evento.key !== 'Enter') return;
      evento.preventDefault();
      agregar();
    };
    return h(
      'div',
      { class: 'rango-nuevo', dataset: { id: `nuevo-${clave}` } },
      h(
        'label',
        { class: 'rango-campo' },
        'Desde',
        h('input', {
          type: 'date',
          value: borrador.desde,
          dataset: { foco: `calendario:${clave}:desde` },
          oninput: (evento) => {
            borrador.desde = evento.target.value;
          },
          onkeydown: alPulsarIntro,
        }),
      ),
      h(
        'label',
        { class: 'rango-campo', title: 'Opcional: vacío es un solo día' },
        'Hasta',
        h('input', {
          type: 'date',
          value: borrador.hasta,
          min: borrador.desde || null,
          oninput: (evento) => {
            borrador.hasta = evento.target.value;
          },
          onkeydown: alPulsarIntro,
        }),
      ),
      h(
        'select',
        {
          class: 'selector',
          'aria-label': 'Parte del día',
          onchange: (evento) => {
            borrador.parte = evento.target.value;
          },
        },
        PARTES.map((parte) => h('option', { value: parte, selected: parte === borrador.parte }, ETIQUETA_DE_PARTE[parte])),
      ),
      h('button', { type: 'button', class: 'primario', onclick: agregar }, 'Agregar'),
    );
  };

  // Los días libres se ven de una persona a la vez, la elegida en el título; entre paréntesis, cuántos tiene anotados cada una.
  const libres = persona
    ? [
        h(
          'h3',
          { class: 'calendario-seccion', dataset: { id: 'titulo-libres' } },
          'Días libres de ',
          h(
            'select',
            {
              class: 'selector',
              'aria-label': 'Persona',
              onchange: (evento) => {
                personaElegida = evento.target.value;
                rechazo = '';
                acciones.repintar();
              },
            },
            personas.map((p) => h('option', { value: p.id, selected: p.id === persona.id }, p.libres.length > 0 ? `${p.nombre} (${p.libres.length})` : p.nombre)),
          ),
        ),
        lista('libre', persona.libres, (rango) => acciones.quitarDiaLibre(persona.id, rango), `${persona.nombre} no tiene días libres anotados.`),
        formulario('libre', (rango) => acciones.agregarDiaLibre(persona.id, rango)),
      ]
    : [
        h('h3', { class: 'calendario-seccion', dataset: { id: 'titulo-libres' } }, 'Días libres'),
        h('p', { class: 'calendario-sin-personas', dataset: { id: 'sin-personas' } }, 'Todavía no hay personas: se crean en «Personas».'),
      ];

  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, 'Calendario'),
    h(
      'p',
      { class: 'dialogo-ayuda', dataset: { id: 'ayuda' } },
      'Lo que no se trabaja. Un feriado vale para todos: «llega / no llega» lo descuenta y el Gantt no avanza en él. Un día libre es de una persona: solo frena, en el Gantt, lo que tiene asignado. La mañana va de 9am a 2pm y la tarde de 2pm a 6pm.',
    ),
    h('h3', { class: 'calendario-seccion', dataset: { id: 'titulo-feriados' } }, 'Feriados'),
    lista('feriado', estado.doc.feriados, acciones.quitarFeriado, 'No hay feriados anotados.'),
    formulario('feriado', acciones.agregarFeriado),
    libres,
    h('p', { class: 'dialogo-error', role: 'alert', hidden: rechazo === '', dataset: { id: 'rechazo' } }, rechazo),
    h('div', { class: 'dialogo-botones', dataset: { id: 'botones' } }, h('button', { type: 'button', onclick: acciones.cerrarCalendario }, 'Cerrar')),
  );
}
