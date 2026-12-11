// Diálogo de repaso: poner al día cuánto le falta a cada hoja pendiente, ver
// si cada cosa llega a su fecha y anotar los totales del día para comparar con
// el repaso siguiente.

import { formatoDia } from '/lib/fechas.js';
import { estimacionDe } from '/lib/reglas.js';
import { lineaDeRepaso } from '/lib/repaso.js';
import { formatoDias } from '/lib/sumas.js';
import { h, pintarEn } from './dom.js';
import { diasEscritos, fechaQueMostrar, lineaDeFecha, nombreDe, rutaDe, textoDePlazo, textoDeRevision } from './piezas.js';

const plural = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;

/** "+1,5 d", "−2 d" o "0 d". */
const conSigno = (dias) => (dias > 0 ? `+${formatoDias(dias)}` : dias < 0 ? `−${formatoDias(-dias)}` : formatoDias(0));

/** "jue 10 dic, 16:40". */
const diaYHora = (momento, anioActual) => `${formatoDia(momento, anioActual)}, ${momento.slice(11)}`;

/** La fecha tentativa con su aviso, como en la tabla de gestión. */
function celdaDeFecha(entregable, { estado }) {
  const fecha = fechaQueMostrar(entregable, estado.plazos.get(entregable.id), estado.ahora);
  if (!fecha) return h('span', { class: 'repaso-sin-dato' }, 'sin fecha');
  return lineaDeFecha(fecha);
}

function nombreConRuta(indice, id) {
  const ruta = rutaDe(indice, id).join(' › ');
  return [h('div', { class: 'repaso-nombre', title: nombreDe(indice.porId.get(id)) }, nombreDe(indice.porId.get(id))), ruta && h('div', { class: 'repaso-ruta', title: ruta }, ruta)];
}

/** Qué cambió desde el último repaso anotado, en una frase. */
function comparacion(doc, linea, anioActual, ahora) {
  const foto = doc.fotoDeRepaso;
  if (!foto) return 'Todavía no hay un repaso anotado con el que comparar. Al terminar este queda anotado.';
  const faltaban = Object.values(foto.hojas).reduce((suma, dias) => suma + (dias ?? 0), 0);
  const cuando = textoDeRevision(foto.fecha, ahora);
  return [
    `Desde el último repaso (${diaYHora(foto.fecha, anioActual)}${cuando === 'hoy' ? '' : `, ${cuando}`}) `,
    `lo que falta pasó de ${formatoDias(faltaban)} a ${formatoDias(linea.faltan)}: `,
    h('strong', `avance ${formatoDias(linea.avance)}`),
    ' · ',
    h('strong', `reestimación ${conSigno(linea.reestimacion)}`),
    ' · ',
    h('strong', `alcance ${conSigno(linea.alcance)}`),
    '.',
  ];
}

// Las piezas del diálogo llevan `data-id` para que un repintado las reconozca
// aunque cambie lo que hay antes: así el campo en el que se escribe no se pierde.
export function pintarRepaso(cuerpo, contexto) {
  const { estado, acciones } = contexto;
  const { indice, porId } = estado.derivados;
  const { docALaVista: doc, ahora } = estado;
  const anioActual = Number(ahora.slice(0, 4));
  // Las hojas que entraron al abrir el repaso siguen en la lista aunque dejen de estar pendientes: se pueden desmarcar.
  const hojas = estado.repaso.ids.filter((id) => porId.has(id));
  const pendientes = hojas.filter((id) => porId.get(id).pendiente);
  const revisadasHoy = pendientes.filter((id) => textoDeRevision(indice.porId.get(id).revisadoEl, ahora) === 'hoy').length;
  const linea = lineaDeRepaso(doc, ahora, estado.derivados);

  /** Intro da la hoja por revisada y pasa a la siguiente: si se cambió el número, lo guarda; si no, anota que sigue igual. */
  const alPulsarEnter = (evento, id) => {
    if (evento.key !== 'Enter') return;
    evento.preventDefault();
    const campo = evento.target;
    const texto = campo.value.trim();
    const sinCambio = !campo.validity.badInput && (texto === '' ? null : Number(texto)) === indice.porId.get(id).dias;
    // Sin cambio el campo no avisa al dejarlo, así que la revisión se anota aquí. Con cambio, lo guarda él al perder el foco.
    if (sinCambio) acciones.darPorRevisado(id);
    const campos = [...cuerpo.querySelectorAll('.repaso-hojas input.dias:not(:disabled)')];
    const siguiente = campos[campos.indexOf(campo) + 1];
    if (!siguiente) {
      campo.blur();
      return;
    }
    siguiente.focus();
    siguiente.select();
  };

  const filaDeHoja = (id) => {
    const e = indice.porId.get(id);
    const info = porId.get(id);
    const estimacion = estimacionDe(e);
    const revision = textoDeRevision(e.revisadoEl, ahora);
    const bloqueos = [...info.bloqueadoPor, ...info.bloqueoHeredado].map((d) => nombreDe(indice.porId.get(d)));
    return h(
      'tr',
      { class: [info.hecho && 'hecho', !info.pendiente && 'fuera'], dataset: { id } },
      h('td', { class: 'r-nombre' }, nombreConRuta(indice, id), info.bloqueado && h('span', { class: 'marca bloqueado', title: `Espera a: ${bloqueos.join(', ')}` }, 'bloqueado')),
      h('td', { class: 'r-fecha' }, celdaDeFecha(e, contexto)),
      h('td', { class: 'r-estimado' }, estimacion === null ? '—' : formatoDias(estimacion)),
      h(
        'td',
        { class: 'r-faltan' },
        h('input', {
          class: 'dias estimado',
          type: 'number',
          min: '0',
          step: 'any',
          value: info.hecho ? '0' : (e.dias ?? ''),
          disabled: !info.pendiente,
          placeholder: 'sin estimar',
          'aria-label': `Días que faltan a ${nombreDe(e)}`,
          dataset: { foco: `repaso:${id}:dias` },
          onkeydown: (evento) => alPulsarEnter(evento, id),
          onchange: (evento) => {
            const escrito = diasEscritos(evento.target, e.dias, acciones);
            if (!escrito) return;
            // Escribir el mismo número de otra forma («3» por «3,0») también es revisarla.
            if (escrito.dias === e.dias) acciones.darPorRevisado(id);
            else acciones.cambiarDias(id, escrito.dias);
          },
        }),
      ),
      h(
        'td',
        { class: 'r-revisado' },
        h('span', { class: ['repaso-revision', revision === 'hoy' && 'al-dia'] }, revision === 'hoy' ? '✓ hoy' : revision),
        info.pendiente &&
          revision !== 'hoy' &&
          h('button', { type: 'button', class: 'boton-fila', title: 'Lo que le falta sigue igual: solo anota que se revisó hoy', onclick: () => acciones.darPorRevisado(id) }, 'Sigue igual'),
      ),
      h(
        'td',
        { class: 'r-hecha' },
        h(
          'label',
          { class: ['repaso-hecha', info.pendiente && e.dias === 0 && 'sugerida'], title: info.pendiente && e.dias === 0 ? 'Ya no le falta nada: ¿está hecha?' : 'Marcar como hecha' },
          h('input', {
            type: 'checkbox',
            class: 'casilla-hecho',
            checked: info.hecho,
            disabled: info.despriorizado || info.motivoHecho === 'heredado',
            onchange: (evento) => acciones.actualizar(id, { hecho: evento.target.checked }),
          }),
          info.pendiente && e.dias === 0 ? '¿hecha?' : 'hecha',
        ),
      ),
    );
  };

  const ramas = [...porId.keys()]
    .filter((id) => !porId.get(id).esHoja && estado.plazos.has(id))
    .sort((a, b) => (indice.porId.get(a).fechaTentativa < indice.porId.get(b).fechaTentativa ? -1 : indice.porId.get(a).fechaTentativa > indice.porId.get(b).fechaTentativa ? 1 : 0));

  const filaDeRama = (id) => {
    const plazo = estado.plazos.get(id);
    return h(
      'tr',
      { dataset: { id } },
      h('td', { class: 'r-nombre' }, nombreConRuta(indice, id)),
      h('td', { class: 'r-fecha' }, celdaDeFecha(indice.porId.get(id), contexto)),
      h('td', { class: 'r-plazo' }, h('span', { class: ['plazo', plazo.estado !== 'llega' && plazo.estado !== 'por-definir' && plazo.estado] }, textoDePlazo(plazo))),
    );
  };

  const repasos = [...doc.repasos].reverse();
  const filaDeRepaso = (repaso) =>
    h(
      'tr',
      h('td', diaYHora(repaso.fecha, anioActual)),
      h('td', { class: 'r-numero' }, formatoDias(repaso.faltan)),
      h('td', { class: 'r-numero' }, String(repaso.sinDefinir)),
      h('td', { class: 'r-numero' }, repaso.avance === null ? '—' : formatoDias(repaso.avance)),
      h('td', { class: 'r-numero' }, repaso.reestimacion === null ? '—' : conSigno(repaso.reestimacion)),
      h('td', { class: 'r-numero' }, repaso.alcance === null ? '—' : conSigno(repaso.alcance)),
    );

  pintarEn(
    cuerpo,
    h('h2', { dataset: { id: 'titulo' } }, `Repaso del ${formatoDia(ahora, anioActual)}`),
    h(
      'div',
      { class: 'repaso-resumen', dataset: { id: 'resumen' } },
      h(
        'p',
        h('strong', `Faltan ${formatoDias(linea.faltan)}`),
        ` en ${plural(pendientes.length, 'hoja pendiente', 'hojas pendientes')}`,
        linea.sinDefinir > 0 && `, ${linea.sinDefinir} sin definir`,
        `. Revisadas hoy: ${revisadasHoy} de ${pendientes.length}.`,
      ),
      h('p', comparacion(doc, linea, anioActual, ahora)),
    ),
    h(
      'div',
      { class: 'repaso-contenido', dataset: { id: 'contenido' } },
      hojas.length === 0
        ? h('p', { class: 'vacio', dataset: { id: 'vacio' } }, 'No hay hojas pendientes que repasar.')
        : h(
            'table',
            { class: 'repaso-tabla repaso-hojas', dataset: { id: 'hojas' } },
            h(
              'thead',
              h(
                'tr',
                h('th', { class: 'r-nombre' }, 'Hoja'),
                h('th', { class: 'r-fecha' }, 'Fecha tentativa'),
                h('th', { class: 'r-estimado', title: 'Lo que se estimó al principio' }, 'Estimado'),
                h('th', { class: 'r-faltan', title: 'Días de esfuerzo que faltan. Intro da la hoja por revisada y pasa a la siguiente.' }, 'Faltan'),
                h('th', { class: 'r-revisado' }, 'Revisado'),
                h('th', { class: 'r-hecha' }),
              ),
            ),
            h('tbody', hojas.map(filaDeHoja)),
          ),
      ramas.length > 0 && h('h3', { dataset: { id: 'titulo-ramas' } }, 'Ramas con fecha'),
      ramas.length > 0 &&
        h(
          'table',
          { class: 'repaso-tabla repaso-ramas', dataset: { id: 'ramas' } },
          h('thead', h('tr', h('th', { class: 'r-nombre' }, 'Rama'), h('th', { class: 'r-fecha' }, 'Fecha tentativa'), h('th', { class: 'r-plazo' }, 'Plazo, por su duración'))),
          h('tbody', ramas.map(filaDeRama)),
        ),
      repasos.length > 0 &&
        h(
          'button',
          { type: 'button', class: 'enlace repaso-ver-historial', 'aria-expanded': String(estado.repaso.verHistorial), dataset: { id: 'ver-historial' }, onclick: acciones.alternarHistorialDeRepasos },
          estado.repaso.verHistorial ? 'Ocultar los repasos anteriores' : `Ver ${plural(repasos.length, 'repaso anterior', 'repasos anteriores')}`,
        ),
      repasos.length > 0 &&
        estado.repaso.verHistorial &&
        h(
          'table',
          { class: 'repaso-tabla repaso-historial', dataset: { id: 'historial' } },
          h(
            'thead',
            h(
              'tr',
              h('th', 'Repaso'),
              h('th', { class: 'r-numero' }, 'Faltaban'),
              h('th', { class: 'r-numero' }, 'Sin definir'),
              h('th', { class: 'r-numero', title: 'Lo que bajó desde el repaso anterior: hojas hechas y hojas a las que les faltaba menos' }, 'Avance'),
              h('th', { class: 'r-numero', title: 'Hojas a las que les faltaba más que en el repaso anterior, o que se definieron' }, 'Reestimación'),
              h('th', { class: 'r-numero', title: 'Hojas nuevas menos las eliminadas, las despriorizadas y las que se desglosaron' }, 'Alcance'),
            ),
          ),
          h('tbody', repasos.map(filaDeRepaso)),
        ),
    ),
    h(
      'div',
      { class: 'dialogo-botones', dataset: { id: 'botones' } },
      h('p', { class: 'ayuda repaso-pie' }, 'Intro da la hoja por revisada y pasa a la siguiente. Todo se guarda solo; «Terminar repaso» anota además los totales de hoy.'),
      h('button', { type: 'button', onclick: acciones.cerrarRepaso }, 'Cerrar'),
      h('button', { type: 'button', class: 'primario', onclick: acciones.terminarRepaso }, 'Terminar repaso'),
    ),
  );
}
