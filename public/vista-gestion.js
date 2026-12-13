// Vista Gestión: tabla-árbol editable y panel de detalle del entregable
// seleccionado. El detalle es el mismo en todas las vistas: el Mapa y el Gantt
// lo muestran a su lado (ver `pintarTodo` en app.js).

import { ancestros, candidatosADependencia, candidatosAPadre } from '/lib/arbol.js';
import { ETIQUETA_DE_HORA, HORAS, HORA_POR_DEFECTO, componerFecha, formatoDia, partesDeFecha } from '/lib/fechas.js';
import { hayFiltro, ordenarParaEmpezar } from '/lib/filtros.js';
import { ordenarPersonas } from '/lib/personas.js';
import { esRaizPrivada } from '/lib/privado.js';
import { DEFINICION_CRITICIDAD, DEFINICION_URGENCIA, ETIQUETAS, ETIQUETA_DE_TAMANO, NIVELES, TAMANOS, estimacionDe, pesoNivel } from '/lib/reglas.js';
import { raicesConBarraEncima } from '/lib/separadores.js';
import { formatoDias, textoSuma } from '/lib/sumas.js';
import { ordenarTags } from '/lib/tags.js';
import { buscadorDeEntregable, despuesDePintar } from './buscador.js';
import { h, pintarEn } from './dom.js';
import { MARCA_DE_FOCO, QUE_ES_PRIVADA, QUE_ES_SEPARADOR, atajoDeFoco, atajoDePlegado, caminoQueMostrar, chipsDePersonas, clasesDeCriticidad, diasEscritos, duracionQueMostrar, estaEnElFoco, estaResaltado, fechaQueMostrar, lineaDeFecha, motivoParaNoReorganizar, nombreDe, nombreDelFoco, notaConFormato, numeroDePrioridad, origenDeCriticidad, plegadoDeTodo, queEsEnFoco, resumenDeNota, rutaDe, senalDelFoco, textoDeCadena, textoDeRevision, textoDeSolape, textoDeTodo, textoDelFoco, tituloDeCriticidad } from './piezas.js';

const DE_MAYOR_A_MENOR = [...NIVELES].reverse();

const MOTIVO_DE_HECHO = {
  heredado: 'Hecho porque un ancestro está marcado como hecho.',
};

/** Para la rama a la que ya no le queda nada pendiente debajo: no se da por hecha sola. */
const QUE_ES_POR_CERRAR = 'Ya no le queda nada pendiente debajo: márcalo como hecho cuando lo des por terminado.';

const MOTIVO_DE_DESPRIORIZADO = {
  heredado: 'Despriorizado porque un ancestro lo está.',
  hijos: 'Despriorizado porque todos sus hijos lo están.',
};

const QUE_ES_DESPRIORIZAR = 'Ya no se tiene que hacer: sigue en su sitio, pero no suma ni bloquea.';

/** La marca de despriorizado se cambia en el propio entregable solo si no le viene de un ancestro ni de sus hijos. */
const despriorizadoPorOtros = (info) => info.motivoDespriorizado === 'heredado' || info.motivoDespriorizado === 'hijos';

const QUE_ES_PARALELIZABLE = {
  hoja: 'Se puede hacer a la vez que lo demás paralelizable: de todo ello, la duración cuenta solo lo más largo.',
  rama: 'Toda la rama se hace a la vez que lo demás paralelizable, como la cola de trabajo de otra persona. Sin marcar, sube por separado lo que tiene en fila y lo que tiene en paralelo.',
};

/**
 * Ctrl+Intro (o Cmd+Intro) en una fila crea un hijo (ver `crearHijoConTeclado`).
 * Los campos de la fila se lo dejan a ella: sin esto, el nombre lo tomaría por
 * un Intro (crearía un hermano) y los días saldrían del campo antes de tiempo.
 * En el detalle, Ctrl+Intro sigue siendo un Intro.
 */
const esCrearHijo = (evento) => evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey) && !evento.altKey && !evento.shiftKey && !evento.isComposing;
const esDeLaFila = (evento) => esCrearHijo(evento) && evento.target.closest('tr.fila') !== null;

const alPulsarEnter = (evento) => {
  if (evento.key === 'Enter' && !esDeLaFila(evento)) evento.target.blur();
};

/**
 * Controles de un entregable; los usan la fila y el panel, cada uno con su prefijo de foco.
 * `crearDebajo`: Intro en el nombre crea el hermano siguiente (ver `teclaEnNombre` en app.js).
 */
function controles(id, prefijo, { estado, acciones }, { crearDebajo = false } = {}) {
  const { indice, porId } = estado.derivados;
  const e = indice.porId.get(id);
  const info = porId.get(id);
  const heredada = e.padre === null ? null : porId.get(e.padre).criticidad.valor;
  const foco = (campo) => ({ foco: `${prefijo}:${id}:${campo}` });
  const estimacion = estimacionDe(e);
  // A una hoja hecha no le falta nada: su campo muestra 0 y lo que le faltaba vuelve si se desmarca.
  const hojaHecha = info.esHoja && info.hecho;

  return {
    nombre: () =>
      h('input', {
        class: 'nombre',
        type: 'text',
        value: e.nombre,
        placeholder: 'Nombre del entregable',
        title: e.nombre,
        'aria-label': 'Nombre',
        dataset: foco('nombre'),
        // Cada tecla se guarda, pero lo escrito de una vez es un solo paso de deshacer.
        oninput: (evento) => acciones.actualizar(id, { nombre: evento.target.value }, { silencioso: true, agrupar: `nombre:${id}` }),
        onchange: acciones.repintar,
        onkeydown: (evento) => {
          if (!esDeLaFila(evento)) acciones.teclaEnNombre(id, evento, { crearDebajo });
        },
      }),

    // Solo está en el detalle: en la fila, un clic suelto lo marcaba sin querer.
    // Marcar algo con hijos pide confirmación (ver `marcarHecho` en app.js).
    hecho: () =>
      h('input', {
        class: 'casilla-hecho',
        type: 'checkbox',
        checked: info.hecho,
        disabled: info.despriorizado || info.motivoHecho === 'heredado',
        'aria-label': 'Hecho',
        dataset: foco('hecho'),
        onchange: (evento) => acciones.marcarHecho(id, evento.target.checked),
      }),

    despriorizado: () =>
      h('input', {
        type: 'checkbox',
        checked: info.despriorizado,
        disabled: despriorizadoPorOtros(info),
        'aria-label': 'Despriorizado',
        dataset: foco('despriorizado'),
        onchange: (evento) => acciones.actualizar(id, { despriorizado: evento.target.checked }),
      }),

    // La casilla de un foco: la del activo o, con varios, la de cada uno (ver `campoDeFocos`).
    enFoco: (otro = estado.ui.focoActivo, rotulo = 'En foco') =>
      h('input', {
        type: 'checkbox',
        checked: e.focos.includes(otro),
        'aria-label': rotulo,
        dataset: foco(`foco:${otro}`),
        onchange: (evento) => acciones.marcarEnFoco(id, evento.target.checked, otro),
      }),

    privado: () =>
      h('input', {
        type: 'checkbox',
        checked: e.privado,
        'aria-label': 'Privada',
        dataset: foco('privado'),
        onchange: (evento) => acciones.marcarPrivada(id, evento.target.checked),
      }),

    separador: () =>
      h('input', {
        type: 'checkbox',
        checked: e.separador,
        'aria-label': 'Separador debajo',
        dataset: foco('separador'),
        onchange: (evento) => acciones.actualizar(id, { separador: evento.target.checked }),
      }),

    criticidad: () => {
      const sinPropia = e.padre === null ? 'Sin definir' : `↳ ${heredada ? ETIQUETAS[heredada] : 'Sin definir'}`;
      return h(
        'select',
        {
          class: ['pastilla', ...clasesDeCriticidad(info.criticidad)],
          title: tituloDeCriticidad(info.criticidad),
          'aria-label': 'Criticidad',
          dataset: foco('criticidad'),
          onchange: (evento) => acciones.actualizar(id, { criticidad: evento.target.value || null }),
        },
        h('option', { value: '', selected: e.criticidad === null }, sinPropia),
        DE_MAYOR_A_MENOR.map((nivel) =>
          h(
            'option',
            { value: nivel, selected: e.criticidad === nivel },
            pesoNivel(nivel) < pesoNivel(heredada) ? `${ETIQUETAS[nivel]} (manda ${ETIQUETAS[heredada]})` : ETIQUETAS[nivel],
          ),
        ),
      );
    },

    urgencia: () =>
      h(
        'select',
        {
          class: ['chip', `urg-${e.urgencia ?? 'nula'}`],
          title: e.urgencia ? DEFINICION_URGENCIA[e.urgencia] : 'Urgencia sin definir',
          'aria-label': 'Urgencia',
          dataset: foco('urgencia'),
          onchange: (evento) => acciones.actualizar(id, { urgencia: evento.target.value || null }),
        },
        h('option', { value: '', selected: e.urgencia === null }, '—'),
        DE_MAYOR_A_MENOR.map((nivel) => h('option', { value: nivel, selected: e.urgencia === nivel }, ETIQUETAS[nivel])),
      ),

    dias: () => {
      const seEstimo = estimacion === null ? '' : ` Se estimó en ${formatoDias(estimacion)}.`;
      let titulo = 'Objetivo o aproximado, en días. No entra en la suma.';
      if (hojaHecha) titulo = `Hecha: no le falta nada.${seEstimo}`;
      else if (info.esHoja) titulo = `Días de esfuerzo que faltan.${estimacion === e.dias ? '' : seEstimo}`;
      return h('input', {
        class: ['dias', info.esHoja ? 'estimado' : 'objetivo'],
        type: 'number',
        min: '0',
        step: 'any',
        value: hojaHecha ? '0' : (e.dias ?? ''),
        disabled: hojaHecha,
        placeholder: info.esHoja ? 'sin estimar' : 'objetivo',
        title: titulo,
        'aria-label': info.esHoja ? 'Días que faltan' : 'Días objetivo',
        dataset: foco('dias'),
        onkeydown: alPulsarEnter,
        onchange: (evento) => {
          const escrito = diasEscritos(evento.target, e.dias, acciones);
          if (escrito) acciones.cambiarDias(id, escrito.dias);
        },
      });
    },

    estimacion: () =>
      h('input', {
        class: 'dias estimado',
        type: 'number',
        min: '0',
        step: 'any',
        value: estimacion ?? '',
        placeholder: 'sin estimar',
        'aria-label': 'Estimación inicial',
        dataset: foco('estimacion'),
        onkeydown: alPulsarEnter,
        onchange: (evento) => {
          const escrito = diasEscritos(evento.target, estimacion, acciones);
          if (escrito) acciones.actualizar(id, { estimacionInicial: escrito.dias });
        },
      }),

    paralelizable: () =>
      h('input', {
        type: 'checkbox',
        checked: e.paralelizable,
        'aria-label': 'Paralelizable',
        dataset: foco('paralelizable'),
        onchange: (evento) => acciones.actualizar(id, { paralelizable: evento.target.checked }),
      }),

    incompleto: (rotulo = 'desglose incompleto') =>
      h(
        'label',
        { class: ['incompleto', e.desgloseIncompleto && 'activo'], title: 'Todavía faltan hojas por identificar en esta rama.' },
        h('input', {
          type: 'checkbox',
          checked: e.desgloseIncompleto,
          dataset: foco('incompleto'),
          onchange: (evento) => acciones.actualizar(id, { desgloseIncompleto: evento.target.checked }),
        }),
        rotulo,
      ),

    /** `conDuracion`: agrega la duración cuando no es la suma, y el aviso de personas repetidas. */
    suma: ({ conDuracion = true } = {}) => {
      const duracion = conDuracion ? duracionQueMostrar(info) : null;
      const solapes = conDuracion ? (estado.solapes.get(id) ?? []) : [];
      return [
        h('span', { class: 'suma' }, textoSuma(info.suma)),
        info.suma.hechos > 0 && h('span', { class: 'suma-hechos' }, ` · ${formatoDias(info.suma.hechos)} hechos`),
        info.suma.despriorizados > 0 && h('span', { class: 'suma-hechos' }, ` · ${formatoDias(info.suma.despriorizados)} despriorizados`),
        duracion && h('span', { class: 'suma-duracion', title: 'Lo que tarda contando lo que se hace a la vez: lo que va en fila se suma y, de lo paralelizable, cuenta lo más largo.' }, ` · ${duracion}`),
        solapes.length > 0 &&
          h('span', { class: 'suma-solape', title: solapes.map((solape) => textoDeSolape(solape, estado.nombresDePersonas, indice)).join(' ') }, ' ⚠'),
      ];
    },
  };
}

/**
 * Atajos de teclado de una fila: Alt+↑ y Alt+↓ la mueven entre sus hermanos,
 * Alt+→ la mete un nivel y Alt+← la saca. Como los botones ↑ y ↓, cuentan solo
 * con los hermanos que se ven (ver `idsQueNoSeVen` en app.js). No es Tab, que sigue pasando del
 * nombre a la criticidad, la urgencia y los días al rellenar la fila.
 */
function atajoDeFila(id, evento, acciones) {
  if (!evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
  const vertical = evento.key === 'ArrowUp' || evento.key === 'ArrowDown';
  // En un desplegable, Alt+↓ lo abre; en un campo de días, las flechas cambian el número.
  if (vertical && evento.target.matches('select, input[type="number"]')) return;
  const atajos = {
    ArrowUp: () => acciones.moverConTeclado(id, -1),
    ArrowDown: () => acciones.moverConTeclado(id, 1),
    ArrowRight: () => acciones.meterUnNivel(id),
    ArrowLeft: () => acciones.sacarUnNivel(id),
  };
  if (!(evento.key in atajos)) return;
  // Alt+← y Alt+→ son también atrás y adelante en el historial del navegador.
  evento.preventDefault();
  atajos[evento.key]();
}

/**
 * ↑ y ↓ en el nombre de una fila pasan al nombre de la fila de arriba o de
 * abajo, en el orden en que se ven (lo plegado y lo filtrado no está en la
 * tabla), como en el Gantt. Llegar a ella la selecciona, como un clic (ver
 * `onfocusin` de la fila), y salir del nombre lo guarda o descarta al recién
 * creado vacío, como salir con Tab (ver `focusout` en app.js). Con Mayús, Ctrl
 * o Cmd las flechas siguen siendo las del campo; con Alt mueven la fila.
 * @returns {boolean} si la tecla era para eso y se pasó (o no había adónde)
 */
function pasarDeFila(evento) {
  const vertical = evento.key === 'ArrowUp' || evento.key === 'ArrowDown';
  if (!vertical || evento.isComposing || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return false;
  if (!evento.target.matches('input.nombre')) return false;
  const nombres = [...evento.currentTarget.closest('tbody').querySelectorAll('tr.fila input.nombre')];
  const otro = nombres[nombres.indexOf(evento.target) + (evento.key === 'ArrowDown' ? 1 : -1)];
  // En la primera y la última no hace nada: tampoco lo del campo, que en Mac llevaría el cursor a un extremo.
  evento.preventDefault();
  if (!otro) return true;
  // Sin el desplazamiento del navegador, que puede centrar la fila: se mueve lo
  // justo para verla entera, también por debajo de la cabecera, que queda fija arriba.
  otro.focus({ preventScroll: true });
  const destino = otro.closest('tr');
  destino.scrollIntoView({ block: 'nearest' });
  const tapado = destino.closest('table').querySelector('th').getBoundingClientRect().bottom - destino.getBoundingClientRect().top;
  if (tapado > 0) destino.closest('.tabla-marco').scrollTop -= tapado;
  // El cursor, al final: listo para seguir escribiendo, sin nada seleccionado que una tecla borre.
  otro.setSelectionRange(otro.value.length, otro.value.length);
  return true;
}

/**
 * Ctrl+Espacio pliega o despliega la rama de la fila, como su triángulo, y
 * Ctrl+Mayús+Espacio pliega o despliega todo, como el botón de la cabecera:
 * para ir abriendo y cerrando mientras se recorren los nombres con ↑ y ↓. Valen
 * desde cualquier control de la fila y el foco se queda donde estaba (si al
 * plegar todo su fila desaparece, pasa al nombre de su raíz). La tecla nunca
 * llega al control: no escribe un espacio, no abre un desplegable ni pulsa un
 * botón. Con un filtro o una búsqueda no hacen nada, como el triángulo y el botón.
 * @returns {boolean} si la tecla era una de las dos
 */
function plegarConTeclado(id, evento, acciones, { plegable, filtroActivo }) {
  const atajo = atajoDePlegado(evento);
  if (!atajo) return false;
  evento.preventDefault();
  if (filtroActivo) return true;
  if (atajo === 'todo') acciones.alternarTodo({ desde: id, focoDeNombre: (raiz) => `fila:${raiz}:nombre` });
  else if (plegable) acciones.alternar('colapsadosGestion', id);
  return true;
}

/**
 * Ctrl+Intro (Cmd+Intro en Mac) crea un hijo de la fila, como su botón «+ hijo»:
 * nace al final de sus hijos, con el cursor en su nombre y en racha (Intro
 * sigue creando hermanos). Vale desde cualquier control de la fila y la tecla
 * nunca llega al control: no pulsa un botón ni sale de un campo por su cuenta
 * (ver `crearHijoConTeclado` en app.js, que confirma antes lo escrito).
 * @returns {boolean} si la tecla era esa
 */
function crearHijoConTeclado(id, evento, acciones) {
  if (!esCrearHijo(evento)) return false;
  evento.preventDefault();
  acciones.crearHijoConTeclado(id, evento.target);
  return true;
}

/**
 * Ctrl+. (Cmd+. en Mac) marca o desmarca la fila para el foco, como su botón
 * ◎. Vale desde cualquier control de la fila; la tecla no llega al control y
 * el foco se queda donde está (con el foco puesto, desmarcarla la hace
 * desaparecer). Ctrl+Mayús+. sigue de largo: pone o quita el foco (ver app.js).
 * @returns {boolean} si la tecla era esa
 */
function marcarConTeclado(id, evento, acciones, marcada) {
  if (atajoDeFoco(evento) !== 'marca') return false;
  evento.preventDefault();
  acciones.marcarEnFoco(id, !marcada);
  return true;
}

/** El título del botón ◎ de la fila, que mete o saca del foco activo. Con varios focos lo nombra. */
function tituloDeMarcar(estado, enFoco) {
  const donde = nombreDelFoco(estado);
  if (donde === 'foco') return enFoco ? 'Desmarcar: deja de estar en foco (Ctrl+.)' : `Marcar para el foco (Ctrl+.). ${queEsEnFoco()}`;
  return enFoco ? `Sacar de ${donde} (Ctrl+.)` : `Poner en ${donde} (Ctrl+.). ${queEsEnFoco(donde)}`;
}

/** `pulsado`: solo para los botones que ponen y quitan algo; dice si ahora está puesto. */
function botonDeFila(texto, titulo, alPulsar, deshabilitado = false, pulsado = undefined) {
  return h(
    'button',
    {
      type: 'button',
      class: 'boton-fila',
      title: titulo,
      'aria-label': titulo,
      'aria-pressed': pulsado === undefined ? undefined : String(pulsado),
      disabled: deshabilitado,
      onclick: (evento) => {
        evento.stopPropagation();
        alPulsar();
      },
    },
    texto,
  );
}

/** `enLista`: la fila va suelta en una lista ordenada, sin sangría ni plegado, con su ruta al lado del nombre. */
function fila(id, contexto, { filtroActivo, enLista = false }) {
  const { estado, acciones } = contexto;
  const { indice, porId } = estado.derivados;
  const e = indice.porId.get(id);
  const info = porId.get(id);
  // En la lista el sitio lo pone la regla: no hay un «debajo» donde crear. Con
  // un filtro o una búsqueda, el nuevo, vacío, no coincidiría y habría que
  // quitarlos para mostrarlo: un Intro por costumbre tras renombrar no puede
  // costar la búsqueda. Ahí Intro solo confirma; para crear quedan «+ hijo» y Ctrl+Intro.
  // Con el foco puesto tampoco: no se reorganiza (ver `motivoParaNoReorganizar`).
  const sinReorganizar = motivoParaNoReorganizar(estado);
  const c = controles(id, 'fila', contexto, { crearDebajo: !enLista && !filtroActivo && !sinReorganizar });
  const colapsado = !filtroActivo && estado.ui.colapsadosGestion.has(id);
  // ↑ y ↓ se mueven entre los hermanos que se ven: los que dejan fuera los filtros o «Solo pendientes» se pasan de largo.
  const hermanos = indice.hijos.get(e.padre).filter((hermano) => estado.filtrado.visibles.has(hermano));
  const bloqueos = [...info.bloqueadoPor, ...info.bloqueoHeredado].map((d) => nombreDe(indice.porId.get(d)));
  const ruta = enLista ? rutaDe(indice, id).join(' › ') : '';
  const fecha = fechaQueMostrar(e, estado.plazos.get(id), estado.ahora);
  const tag = estado.tags.get(e.tag);
  // Lo marcado como paralelizable solo cuenta en paralelo mientras no espere a nada.
  const marcadoParalelo = info.pendiente && e.paralelizable;
  // ◎ y Ctrl+. meten o sacan del foco activo.
  const enFoco = estaEnElFoco(estado, id);
  const alternador = info.esHoja
    ? h('span', { class: 'alternar' })
    : h(
        'button',
        {
          type: 'button',
          class: 'alternar',
          'aria-expanded': String(!colapsado),
          'aria-label': colapsado ? 'Expandir' : 'Contraer',
          disabled: filtroActivo,
          onclick: (evento) => {
            evento.stopPropagation();
            acciones.alternar('colapsadosGestion', id);
          },
        },
        colapsado ? '▸' : '▾',
      );

  return h(
    'tr',
    {
      class: [
        'fila',
        info.esHoja ? 'hoja' : 'rama',
        info.profundidad === 0 && !enLista && 'raiz',
        info.hecho && 'hecho',
        info.despriorizado && 'despriorizado',
        !estado.filtrado.coincidencias.has(id) && 'contexto',
        estado.seleccion === id && 'seleccionada',
        // Con el foco puesto, lo marcado en el activo lleva una franja del acento y el nombre en negrita.
        estaResaltado(estado, id) && 'enfocada',
        tag && 'con-tag',
      ],
      // La fila toma el color de su tag (ver `.fila.con-tag` en estilos.css); sin tag, un gris tenue. El nombre del tag no se repite en ella: está en el detalle.
      style: tag && { '--tag': tag.color },
      dataset: { id },
      onclick: () => acciones.seleccionar(id),
      onfocusin: () => acciones.seleccionar(id),
      onkeydown: (evento) => {
        if (plegarConTeclado(id, evento, acciones, { plegable: !info.esHoja, filtroActivo })) return;
        if (crearHijoConTeclado(id, evento, acciones)) return;
        if (marcarConTeclado(id, evento, acciones, enFoco)) return;
        if (pasarDeFila(evento)) return;
        // En la lista el sitio lo pone la regla, no el árbol: no hay hermanos entre los que moverse.
        if (!enLista) atajoDeFila(id, evento, acciones);
      },
    },
    h(
      'td',
      { class: 'c-nombre' },
      h(
        'div',
        { class: 'celda-nombre', style: { '--nivel': enLista ? '0' : String(info.profundidad) } },
        !enLista && alternador,
        // La fecha y lo paralelizable van en una segunda línea, debajo del nombre, para no quitarle sitio.
        h(
          'div',
          { class: 'nombre-y-fecha' },
          // El número de prioridad va justo antes del nombre y la señal ◌ justo
          // después, en su misma línea: el nombre se estrecha y ellas no se
          // cortan, por honda que esté la fila. Siempre hay envoltorio, y el
          // hueco del número está aunque no haya número (escondido), para que
          // marcar o desmarcar no rehaga el campo que tiene el cursor.
          h('div', { class: 'linea-del-nombre' }, numeroDePrioridad(estado, id) ?? h('span', { class: 'hueco-de-prioridad', hidden: true }), c.nombre(), senalDelFoco(id, estado)),
          (fecha || marcadoParalelo) &&
            h(
              'span',
              { class: 'bajo-el-nombre' },
              fecha && lineaDeFecha(fecha),
              marcadoParalelo &&
                h(
                  'span',
                  { class: ['paralelo-de-fila', !info.enParalelo && 'en-fila'], title: info.enParalelo ? QUE_ES_PARALELIZABLE[info.esHoja ? 'hoja' : 'rama'] : PARALELIZABLE_EN_FILA },
                  info.enParalelo ? '∥ en paralelo' : '∥ en fila: espera',
                ),
            ),
        ),
        ruta && h('span', { class: 'ruta-en-lista', title: ruta }, ruta),
        // Se ve qué está hecho, pero desde la fila no se puede marcar: eso va en el detalle.
        info.hecho && h('span', { class: 'marca hecho', role: 'img', title: MOTIVO_DE_HECHO[info.motivoHecho] ?? 'Hecho', 'aria-label': 'Hecho' }, '✓'),
        info.bloqueado && h('span', { class: 'marca bloqueado', title: `Espera a: ${bloqueos.join(', ')}` }, 'bloqueado'),
        info.despriorizado && h('span', { class: 'marca despriorizado', title: MOTIVO_DE_DESPRIORIZADO[info.motivoDespriorizado] ?? QUE_ES_DESPRIORIZAR }, 'despriorizado'),
        esRaizPrivada(e) && h('span', { class: 'marca privado', title: QUE_ES_PRIVADA }, 'privada'),
        e.nota.trim() &&
          h('button', { type: 'button', class: 'marca con-nota', title: `Descripción: ${resumenDeNota(e.nota)}`, 'aria-label': 'Abrir la descripción', onclick: () => acciones.abrirNota(id) }, '✎'),
      ),
    ),
    h('td', { class: 'c-criticidad' }, c.criticidad()),
    h('td', { class: 'c-urgencia' }, c.urgencia()),
    h('td', { class: 'c-personas' }, chipsDePersonas(info.personas, estado.nombresDePersonas)),
    h('td', { class: 'c-dias' }, c.dias()),
    h('td', { class: 'c-suma' }, info.esHoja ? null : c.suma()),
    h('td', { class: 'c-incompleto' }, info.esHoja ? null : c.incompleto('incompleto')),
    h(
      'td',
      { class: 'c-acciones' },
      botonDeFila('+ hijo', sinReorganizar ?? 'Crear un hijo (Ctrl+Intro)', () => acciones.crearHijo(id), Boolean(sinReorganizar)),
      // En la lista el orden lo pone la regla, no la posición entre hermanos.
      !enLista && botonDeFila('↑', sinReorganizar ?? 'Subir entre sus hermanos', () => acciones.mover(id, -1), Boolean(sinReorganizar) || hermanos[0] === id),
      !enLista && botonDeFila('↓', sinReorganizar ?? 'Bajar entre sus hermanos', () => acciones.mover(id, 1), Boolean(sinReorganizar) || hermanos.at(-1) === id),
      botonDeFila(
        '⊘',
        MOTIVO_DE_DESPRIORIZADO[info.motivoDespriorizado] ?? (info.despriorizado ? 'Quitar el despriorizado: vuelve a contar' : `Despriorizar. ${QUE_ES_DESPRIORIZAR}`),
        () => acciones.actualizar(id, { despriorizado: !e.despriorizado }),
        despriorizadoPorOtros(info),
        info.despriorizado,
      ),
      botonDeFila(
        enFoco ? MARCA_DE_FOCO.con : MARCA_DE_FOCO.sin,
        tituloDeMarcar(estado, enFoco),
        () => acciones.marcarEnFoco(id, !enFoco),
        false,
        enFoco,
      ),
      botonDeFila('✕', sinReorganizar ?? 'Eliminar', () => acciones.eliminar(id), Boolean(sinReorganizar)),
    ),
  );
}

/**
 * Pliega o expande todas las ramas de una vez, alineado con las flechas de las
 * filas. Si hay algo expandido a la vista, pliega todo y quedan solo las raíces;
 * si no, expande todo (ver `plegadoDeTodo`). Como las flechas, no actúa con un
 * filtro o una búsqueda. Lo mismo hace Ctrl+Mayús+Espacio en una fila.
 */
function alternadorDeTodo({ estado, acciones }, filtroActivo) {
  const { ramas, hayExpandido } = plegadoDeTodo(estado);
  const titulo = hayExpandido ? 'Contraer todo: dejar solo las raíces' : 'Expandir todo';
  return h(
    'button',
    {
      type: 'button',
      class: 'alternar',
      title: titulo,
      'aria-label': titulo,
      disabled: filtroActivo || ramas.length === 0,
      onclick: () => acciones.alternarTodo(),
    },
    hayExpandido ? '▾' : '▸',
  );
}

export function pintarTabla(tabla, contexto) {
  const { estado } = contexto;
  const { indice } = estado.derivados;
  const { visibles, coincidencias } = estado.filtrado;
  // Con un filtro o una búsqueda se muestra todo lo que coincide, sin plegar.
  const filtroActivo = hayFiltro(estado.ui);
  // "Para empezar" no es un árbol: es una lista de hojas en el orden en que conviene tomarlas.
  const enLista = estado.ui.filtro === 'para-empezar';

  const filas = [];
  if (enLista) {
    for (const id of ordenarParaEmpezar(estado.derivados, coincidencias)) filas.push(fila(id, contexto, { filtroActivo, enLista }));
  } else {
    // Las barras entre grupos de raíces se deciden con el documento entero: con
    // «Ocultar privadas», el separador de una raíz oculta también agrupa.
    const conBarra = raicesConBarraEncima(estado.doc.entregables, visibles);
    const recorrer = (id) => {
      if (!visibles.has(id)) return;
      if (conBarra.has(id)) filas.push(h('tr', { class: 'separador-de-raices', 'aria-hidden': 'true' }, h('td', { colspan: '8' })));
      filas.push(fila(id, contexto, { filtroActivo }));
      if (filtroActivo || !estado.ui.colapsadosGestion.has(id)) indice.hijos.get(id).forEach(recorrer);
    };
    indice.hijos.get(null).forEach(recorrer);
  }

  if (filas.length === 0) {
    const { acciones } = contexto;
    const enfocado = textoDelFoco(estado);
    let mensaje = 'Ningún entregable coincide con el filtro o la búsqueda.';
    // Con foco, sin filtro ni búsqueda, solo «Solo pendientes» puede dejarlo vacío.
    if (enfocado) mensaje = hayFiltro(estado.ui) ? `Nada de ${enfocado} coincide con el filtro o la búsqueda.` : `En ${enfocado} no queda nada pendiente.`;
    if (indice.porId.size === 0) {
      // Quien abre la herramienta por primera vez llega aquí: se le dice por dónde empezar y dónde está la Ayuda.
      mensaje = [
        'Todavía no hay entregables. Crea el primero con «+ Raíz».',
        h('br'),
        '¿Primera vez? Mira la ',
        h('button', { type: 'button', class: 'enlace', onclick: acciones.abrirAyuda }, 'Ayuda'),
        ', también en «Más ▾».',
      ];
    } else if (enLista && estado.ui.busqueda.trim() === '') {
      mensaje = `No hay nada para empezar${enfocado ? ` en ${enfocado}` : ''}: lo pendiente está bloqueado o ya está todo hecho.`;
    }
    pintarEn(tabla, h('p', { class: 'vacio' }, mensaje));
    return;
  }

  pintarEn(
    tabla,
    enLista &&
      h(
        'p',
        { class: 'nota-de-lista' },
        'Hojas pendientes que no esperan a nada. Van de más a menos urgentes y, a igual urgencia, de más a menos críticas.',
      ),
    h(
      'table',
      // En la lista todo son hojas: las columnas de las ramas (suma y desglose) se esconden y el nombre gana ese sitio.
      { class: ['tabla', enLista && 'en-lista'] },
      h(
        'thead',
        h(
          'tr',
          h('th', { class: 'c-nombre' }, enLista ? 'Entregable' : h('div', { class: 'cabecera-nombre' }, alternadorDeTodo(contexto, filtroActivo), 'Entregable')),
          h('th', { class: 'c-criticidad' }, 'Criticidad'),
          h('th', { class: 'c-urgencia' }, 'Urgencia'),
          h('th', { class: 'c-personas', title: 'Con borde continuo, las asignadas al entregable. Con borde discontinuo, las que solo están en lo que cuelga de él.' }, 'Personas'),
          h('th', { class: 'c-dias', title: 'En una hoja, los días que le faltan. En un padre, un objetivo que no se suma.' }, 'Días'),
          h('th', { class: 'c-suma' }, 'Suma de lo que cuelga'),
          h('th', { class: 'c-incompleto', title: 'Marca las ramas a las que todavía les faltan hojas por identificar.' }, 'Desglose'),
          h('th', { class: 'c-acciones' }),
        ),
      ),
      h('tbody', filas),
    ),
  );
}

function campo(rotulo, control, ayuda) {
  return h('div', { class: 'campo' }, h('div', { class: 'campo-rotulo' }, rotulo), control, ayuda && h('p', { class: 'ayuda' }, ayuda));
}

function textoDeOrigen(indice, e, info) {
  const { valor, origen } = info.criticidad;
  if (!valor) return 'Sin definir. Las raíces no heredan: asígnale una.';
  if (origen === 'propia') return `Propia. ${DEFINICION_CRITICIDAD[valor]}`;
  const de = nombreDe(indice.porId.get(origenDeCriticidad(indice, e.id, valor)));
  const cede = e.criticidad ? `La propia (${ETIQUETAS[e.criticidad]}) es más baja, así que manda la heredada de «${de}».` : `Heredada de «${de}».`;
  return `${cede} ${DEFINICION_CRITICIDAD[valor]}`;
}

const PARALELIZABLE_EN_FILA = 'Ahora cuenta en fila: espera a algo que sigue pendiente.';

function ayudaDeDias(e, info, ahora) {
  if (!info.esHoja) return 'Aproximado u objetivo deseable. No entra en la suma.';
  if (info.hecho) return `Hecha: no le falta nada.${e.dias ? ` Si se desmarca, le vuelven a faltar ${formatoDias(e.dias)}.` : ''}`;
  const revision = textoDeRevision(e.revisadoEl, ahora);
  return `Días de esfuerzo que faltan. Sin número, la hoja cuenta como no definida y no suma. ${revision === 'sin revisar' ? 'Todavía sin revisar.' : `Revisado ${revision}.`}`;
}

/** La duración de una rama pendiente: lo que tiene en fila más lo más largo de lo paralelizable. Con los avisos de personas repetidas. */
function campoDeDuracion(id, { estado }) {
  const { indice, porId } = estado.derivados;
  const info = porId.get(id);
  if (info.esHoja || !info.pendiente) return null;
  const { enFila, enParalelo, dias } = info.duracion;
  const esMinimo = info.suma.noDefinidas > 0 || info.suma.incompletas > 0;
  const solapes = estado.solapes.get(id) ?? [];
  return campo(
    'Duración',
    [
      h('p', { class: 'camino-linea' }, h('strong', `${esMinimo ? 'Al menos ' : ''}${formatoDias(dias)}`), enParalelo > 0 && `: ${formatoDias(enFila)} en fila + ${formatoDias(enParalelo)} en paralelo`),
      solapes.map((solape) => h('p', { class: 'aviso-de-solape' }, `⚠ ${textoDeSolape(solape, estado.nombresDePersonas, indice)} La duración los da por superpuestos.`)),
    ],
    enParalelo > 0
      ? 'Lo que va en fila se suma; de lo paralelizable cuenta solo lo más largo.'
      : 'Igual a la suma: nada de lo que cuelga cuenta en paralelo.',
  );
}

/** La fecha tentativa de finalización: un día y una de las horas que se ofrecen. */
function campoDeFecha(id, { estado, acciones }) {
  const { indice, porId } = estado.derivados;
  const entregable = indice.porId.get(id);
  const fecha = fechaQueMostrar(entregable, estado.plazos.get(id), estado.ahora);
  const partes = fecha ? partesDeFecha(entregable.fechaTentativa) : null;
  const hora = partes?.hora ?? HORA_POR_DEFECTO;

  return campo(
    'Fecha tentativa de finalización',
    h(
      'div',
      { class: 'fecha-campos' },
      h('input', {
        class: 'fecha-dia',
        type: 'date',
        value: partes?.dia ?? '',
        'aria-label': 'Día',
        dataset: { foco: `detalle:${id}:fecha` },
        onchange: (evento) => acciones.actualizar(id, { fechaTentativa: evento.target.value ? componerFecha(evento.target.value, hora) : null }),
      }),
      h(
        'select',
        {
          class: 'fecha-hora',
          'aria-label': 'Hora',
          title: partes ? 'Hora' : 'Elige antes el día',
          disabled: !partes,
          dataset: { foco: `detalle:${id}:hora` },
          onchange: (evento) => acciones.actualizar(id, { fechaTentativa: componerFecha(partes.dia, Number(evento.target.value)) }),
        },
        HORAS.map((opcion) => h('option', { value: String(opcion), selected: opcion === hora }, ETIQUETA_DE_HORA[opcion])),
      ),
      partes && h('button', { type: 'button', class: 'boton-fila', title: 'Quitar la fecha', 'aria-label': 'Quitar la fecha', onclick: () => acciones.actualizar(id, { fechaTentativa: null }) }, '✕'),
    ),
    fecha
      ? [`Para el ${fecha.larga}.`, fecha.plazo && ' ', fecha.plazo && h('span', { class: ['plazo', fecha.estado] }, fecha.plazo)]
      : `Sin fecha. Al elegir el día queda a las ${ETIQUETA_DE_HORA[HORA_POR_DEFECTO]}; se puede cambiar a las ${ETIQUETA_DE_HORA[HORAS[0]]} o a las ${ETIQUETA_DE_HORA[HORAS[1]]}.`,
  );
}

/**
 * El inicio que le viene de arriba: el más tardío de sus ancestros, como
 * `{dia, de}`, o null si ninguno tiene. A igualdad, el del más cercano. Es la
 * misma regla que usa el Gantt (ver `programar` en lib/gantt.js).
 */
function inicioHeredado(indice, id) {
  let heredado = null;
  for (const ancestro of ancestros(indice, id)) {
    const { inicio } = indice.porId.get(ancestro);
    if (inicio && (!heredado || inicio > heredado.dia)) heredado = { dia: inicio, de: ancestro };
  }
  return heredado;
}

/** El inicio («no antes de»): un día que se puede quitar. Dice si le viene uno más tardío de un ancestro, como la criticidad heredada. */
function campoDeInicio(id, { estado, acciones }) {
  const { indice, porId } = estado.derivados;
  const { inicio } = indice.porId.get(id);
  const heredado = inicioHeredado(indice, id);
  const dia = (d) => formatoDia(`${d}T09:00`, Number(estado.ahora.slice(0, 4)));
  // Solo a una rama le cuelga algo que lo herede.
  const loHeredan = porId.get(id).esHoja ? '' : ' Lo heredan los que cuelgan de él.';
  let ayuda;
  if (heredado && (!inicio || heredado.dia > inicio)) {
    const de = `«${nombreDe(indice.porId.get(heredado.de))}»`;
    ayuda = inicio
      ? `El propio es anterior, así que manda el heredado de ${de}: no antes del ${dia(heredado.dia)}.`
      : `Heredado de ${de}: no antes del ${dia(heredado.dia)}.`;
  } else {
    ayuda = inicio ? `No empieza antes de las 9am de ese día.${loHeredan}` : `Sin definir: el Gantt lo pone en cuanto se pueda.${loHeredan}`;
  }
  return campo(
    'Inicio (no antes de)',
    h(
      'div',
      { class: 'fecha-campos' },
      h('input', {
        class: 'fecha-dia',
        type: 'date',
        value: inicio ?? '',
        'aria-label': 'Inicio (no antes de)',
        dataset: { foco: `detalle:${id}:inicio` },
        onchange: (evento) => acciones.actualizar(id, { inicio: evento.target.value || null }),
      }),
      inicio && h('button', { type: 'button', class: 'boton-fila', title: 'Quitar el inicio', 'aria-label': 'Quitar el inicio', onclick: () => acciones.actualizar(id, { inicio: null }) }, '✕'),
    ),
    ayuda,
  );
}

/**
 * El tamaño a ojo. Solo se ofrece cuando el Gantt lo usa: en lo pendiente que
 * falta definir (una hoja sin días, una rama con algo sin definir o con el
 * desglose incompleto). Con todo definido no cuenta, y no se muestra.
 */
function campoDeTamano(id, { estado, acciones }) {
  const { indice, porId } = estado.derivados;
  const info = porId.get(id);
  if (!info.pendiente || (info.suma.noDefinidas === 0 && info.suma.incompletas === 0)) return null;
  const { tamano } = indice.porId.get(id);
  return campo(
    'Tamaño',
    h(
      'select',
      {
        class: 'selector',
        'aria-label': 'Tamaño',
        dataset: { foco: `detalle:${id}:tamano` },
        onchange: (evento) => acciones.actualizar(id, { tamano: evento.target.value || null }),
      },
      h('option', { value: '', selected: !tamano }, 'Sin tamaño'),
      Object.keys(TAMANOS).map((opcion) => h('option', { value: opcion, selected: opcion === tamano }, ETIQUETA_DE_TAMANO[opcion])),
    ),
    `A ojo, ${info.esHoja ? 'mientras no tenga días' : 'lo que durará la rama mientras le falte definir algo'}: solo lo dibuja el Gantt. No entra en sumas ni en «llega / no llega».`,
  );
}

/** La nota, que en la página se llama «Descripción», como queda con su formato. Se escribe en un diálogo aparte, donde cabe una larga. */
function campoDeNota(id, { estado, acciones }) {
  const { nota } = estado.derivados.indice.porId.get(id);
  const hayNota = nota.trim() !== '';
  return campo(
    'Descripción',
    [
      hayNota && h('div', { class: 'nota-lectura', title: 'Doble clic para editarla', ondblclick: () => acciones.abrirNota(id) }, notaConFormato(nota)),
      h('button', { type: 'button', class: 'enlace', dataset: { foco: `detalle:${id}:nota` }, onclick: () => acciones.abrirNota(id) }, hayNota ? 'Editar la descripción' : 'Agregar una descripción'),
    ],
    !hayNota && 'Tu ayuda memoria. Puede ser larga y admite negrita y viñetas.',
  );
}

/** El tag del entregable, con lo necesario para ponerle otro o quitárselo. */
function campoDeTag(id, { estado, acciones }) {
  const tag = estado.tags.get(estado.derivados.indice.porId.get(id).tag);
  const tags = ordenarTags(estado.doc.tags);
  return campo(
    'Tag',
    [
      h(
        'div',
        { class: 'tag-campo' },
        h('span', { class: ['tag-muestra', !tag && 'sin-tag'], style: tag && { '--tag': tag.color } }),
        h(
          'select',
          {
            class: 'selector',
            'aria-label': 'Tag',
            dataset: { foco: `detalle:${id}:tag` },
            disabled: tags.length === 0,
            onchange: (evento) => acciones.ponerTag(id, evento.target.value || null),
          },
          h('option', { value: '', selected: !tag }, 'Sin tag'),
          tags.map((t) => h('option', { value: t.id, selected: t.id === tag?.id }, t.nombre)),
        ),
      ),
      h('button', { type: 'button', class: 'enlace gestionar-tags', onclick: acciones.abrirTags }, 'Gestionar tags'),
    ],
    tags.length === 0 ? 'Todavía no hay tags: créalos con «Gestionar tags».' : 'Le da su color a la fila. Es solo de este entregable: no pasa a lo que cuelga de él.',
  );
}

/** Las personas asignadas al entregable, con lo necesario para asignar y quitar. */
function campoDePersonas(id, { estado, acciones }) {
  const { propias, deAbajo } = estado.derivados.porId.get(id).personas;
  const nombre = (persona) => estado.nombresDePersonas.get(persona) ?? persona;
  const disponibles = ordenarPersonas(estado.doc.personas).filter((p) => !propias.includes(p.id));

  let ayuda = 'Quién se encarga. Una rama no pasa sus personas a lo que cuelga de ella.';
  if (deAbajo.length > 0) ayuda = `En lo que cuelga de él ${deAbajo.length === 1 ? 'también está' : 'también están'}: ${deAbajo.map(nombre).join(', ')}.`;
  else if (estado.doc.personas.length === 0) ayuda = 'Todavía no hay personas: créalas con «Gestionar personas».';

  return campo(
    'Personas',
    [
      propias.length > 0 &&
        h(
          'ul',
          { class: 'dependencias' },
          propias.map((persona) =>
            h(
              'li',
              h('span', { class: 'dependencia-nombre' }, nombre(persona)),
              h('button', {
                type: 'button',
                class: 'boton-fila',
                title: 'Quitar a esta persona',
                'aria-label': `Quitar a ${nombre(persona)}`,
                onclick: () => acciones.desasignar(id, persona),
              }, '✕'),
            ),
          ),
        ),
      h(
        'select',
        {
          class: 'selector',
          'aria-label': 'Asignar persona',
          dataset: { foco: `detalle:${id}:persona` },
          disabled: disponibles.length === 0,
          onchange: (evento) => {
            const elegida = evento.target.value;
            evento.target.value = '';
            if (elegida) acciones.asignar(id, elegida);
          },
        },
        h('option', { value: '' }, 'Asignar persona…'),
        disponibles.map((p) => h('option', { value: p.id }, p.nombre)),
      ),
      h('button', { type: 'button', class: 'enlace gestionar-personas', onclick: acciones.abrirPersonas }, 'Gestionar personas'),
    ],
    ayuda,
  );
}

/** Lo que falta para terminar el entregable contando sus dependencias; null si no añade nada a lo que ya se ve. */
function campoDeCamino(id, { estado, acciones }) {
  const { indice } = estado.derivados;
  const camino = caminoQueMostrar(estado.derivados, id);
  if (!camino) return null;
  const { todo, cadena } = camino;
  const dias = (paso) => (indice.porId.get(paso).dias === null ? 'sin estimar' : formatoDias(indice.porId.get(paso).dias));

  return campo(
    'Para terminarlo',
    [
      h('p', { class: 'camino-linea' }, 'Todo lo necesario: ', h('strong', textoDeTodo(todo))),
      todo.ajenas > 0 &&
        h('p', { class: 'ayuda' }, `Incluye ${todo.ajenas === 1 ? '1 hoja' : `${todo.ajenas} hojas`} de fuera que tienen que estar hechas antes.`),
      h('p', { class: 'camino-linea' }, 'Cadena más larga: ', h('strong', textoDeCadena(cadena))),
      h(
        'ol',
        { class: 'cadena' },
        cadena.pasos.map((paso) =>
          h(
            'li',
            paso === id
              ? h('span', { class: 'cadena-nombre' }, nombreDe(indice.porId.get(paso)))
              : h('button', { type: 'button', class: 'enlace cadena-nombre', title: 'Ir a este entregable', onclick: () => acciones.mostrarEntregable(paso) }, nombreDe(indice.porId.get(paso))),
            ' ',
            h('span', { class: 'cadena-dias' }, dias(paso)),
          ),
        ),
      ),
    ],
    'La cadena es lo mínimo que falta aunque todo lo demás se haga en paralelo: cada hoja espera a la anterior.',
  );
}

/**
 * Hecho y despriorizado, juntos y a la vista: son lo que decide si algo cuenta.
 * Son casillas con su rótulo, lejos de lo que se pulsa a menudo (el nombre
 * está encima, pero es un campo de texto). La ayuda solo aparece cuando hay
 * algo que explicar: por qué está así sin haberlo marcado, o que ya se puede cerrar.
 * Al lado, con la misma forma, «En foco» (con un solo foco): no cuenta en nada,
 * pero es lo otro que se marca a menudo, y así se marca también desde el Mapa
 * y el Gantt. Con varios focos, van debajo, una por foco (ver `campoDeFocos`).
 */
function campoDeEstado(id, c, { estado }) {
  const info = estado.derivados.porId.get(id);
  let tituloDeHecho = info.esHoja ? 'Marcar como hecha' : 'Marcar como hecho, con todo lo que cuelga de él. Pide confirmación.';
  if (info.despriorizado) tituloDeHecho = 'Está despriorizado: no cuenta como hecho ni como pendiente.';
  else if (MOTIVO_DE_HECHO[info.motivoHecho]) tituloDeHecho = MOTIVO_DE_HECHO[info.motivoHecho];
  const ayuda = MOTIVO_DE_DESPRIORIZADO[info.motivoDespriorizado] ?? MOTIVO_DE_HECHO[info.motivoHecho] ?? (info.porCerrar ? QUE_ES_POR_CERRAR : null);
  const casilla = (control, rotulo, titulo, activa, clase) =>
    h('label', { class: ['casilla-de-estado', clase, activa && 'activa', control.disabled && 'deshabilitada'], title: titulo }, control, rotulo);
  return campo(
    'Estado',
    h(
      'div',
      { class: 'estado-campos' },
      casilla(c.hecho(), 'Hecho', tituloDeHecho, info.hecho, 'de-hecho'),
      casilla(c.despriorizado(), 'Despriorizado', MOTIVO_DE_DESPRIORIZADO[info.motivoDespriorizado] ?? QUE_ES_DESPRIORIZAR, info.despriorizado, 'de-despriorizado'),
      // Con varios focos, cada uno tiene su casilla en su propio campo (ver `campoDeFocos`).
      estado.doc.focos.length === 1 && casilla(c.enFoco(), 'En foco', queEsEnFoco(), estaEnElFoco(estado, id), 'de-foco'),
    ),
    ayuda,
  );
}

/**
 * Con varios focos, una casilla por foco, con su nombre, para meter o sacar el
 * entregable de cualquiera sin cambiar el activo. Van en el orden de la lista
 * de focos y se envuelven en varias líneas si no caben. Con uno solo no hay
 * campo: su casilla «En foco» va en el estado.
 */
function campoDeFocos(id, c, { estado }) {
  const { focos } = estado.doc;
  if (focos.length === 1) return null;
  const suyos = estado.derivados.indice.porId.get(id).focos;
  return campo(
    'En foco',
    h(
      'div',
      { class: 'estado-campos focos-campos' },
      focos.map((foco) =>
        h(
          'label',
          { class: ['casilla-de-estado', 'de-foco', suyos.includes(foco.id) && 'activa'], title: `«${foco.nombre}»: con este foco activo y puesto en la barra (Ctrl+Mayús+.), solo se ve lo marcado en él, lo que cuelga de ello y lo pendiente que lo bloquea.` },
          c.enFoco(foco.id, foco.nombre),
          h('span', { class: 'casilla-nombre' }, foco.nombre),
        ),
      ),
    ),
  );
}

/** Cómo va una dependencia: solo bloquea mientras sigue pendiente. */
function estadoDeDependencia(info) {
  if (info.despriorizado) return h('span', { class: 'dependencia-estado despriorizada', title: 'Ya no se tiene que hacer, así que no bloquea.' }, 'despriorizado');
  return h('span', { class: ['dependencia-estado', info.hecho ? 'hecha' : 'pendiente'] }, info.hecho ? '✓ hecho' : 'pendiente');
}

/**
 * El botón que esconde el detalle; para volver a mostrarlo queda la pestaña
 * «« Detalle» (`#mostrar-detalle` en index.html). Su clave de foco es fija: al
 * mostrar el detalle con la pestaña, el foco pasa aquí.
 */
function botonDeEsconder(acciones) {
  return h(
    'button',
    {
      type: 'button',
      class: 'esconder-detalle',
      title: 'Esconder el detalle',
      'aria-label': 'Esconder el detalle',
      'aria-controls': 'detalle',
      'aria-expanded': 'true',
      dataset: { foco: 'detalle:esconder' },
      onclick: () => acciones.esconderDetalle(true),
    },
    h('span', { class: 'flecha', 'aria-hidden': 'true' }, '»'),
  );
}

/**
 * El panel de detalle del entregable seleccionado, en Gestión, el Mapa y el
 * Gantt. Si se ve o no lo decide app.js; aquí solo cambia, según la vista, qué
 * se pinta sin selección y el enlace «Ver en Gestión», que solo tiene sentido fuera de Gestión.
 */
export function pintarDetalle(detalle, contexto) {
  const { estado, acciones } = contexto;
  const { indice, porId } = estado.derivados;
  const id = estado.seleccion;
  const fueraDeGestion = estado.ui.vista !== 'gestion';
  if (!id || !indice.porId.has(id)) {
    // En el Mapa y en el Gantt, sin selección no hay panel: no se pinta nada.
    pintarEn(
      detalle,
      !fueraDeGestion && [
        h('div', { class: 'detalle-cabecera solo-boton' }, botonDeEsconder(acciones)),
        h('p', { class: 'vacio' }, 'Selecciona un entregable para ver sus personas, su tag, su descripción, sus dependencias y moverlo a otro padre.'),
      ],
    );
    despuesDePintar();
    return;
  }

  const lista = estado.docALaVista.entregables;
  const e = indice.porId.get(id);
  const info = porId.get(id);
  const c = controles(id, 'detalle', contexto);
  // Con el foco puesto no se duplica, no se elimina ni se cambia de padre (ver `motivoParaNoReorganizar`).
  const sinReorganizar = motivoParaNoReorganizar(estado);
  const ruta = rutaDe(indice, id);
  const tipo = e.padre === null ? (info.esHoja ? 'Raíz sin hijos' : 'Raíz') : info.esHoja ? 'Hoja' : 'Rama';
  const conRuta = (otro) => [...rutaDe(indice, otro), nombreDe(indice.porId.get(otro))].join(' › ');
  const dependientes = lista.filter((otro) => otro.dependeDe.includes(id));
  // «Depende de» y «Padre» se eligen con un buscador (ver buscador.js): lo que no
  // se puede elegir no sale, y la ruta de cada resultado dice de dónde cuelga.
  const buscador = { derivados: estado.derivados, cerca: id };

  pintarEn(
    detalle,
    h(
      'div',
      { class: 'detalle-cabecera' },
      h('p', { class: 'detalle-ruta' }, h('span', { class: 'detalle-tipo' }, tipo), ruta.length > 0 && ` · ${ruta.join(' › ')}`),
      h(
        'div',
        { class: 'detalle-enlaces' },
        h(
          'button',
          { type: 'button', class: 'enlace copiar-resumen', title: 'Copia un resumen en texto de este entregable y de sus hijos directos, para compartirlo por chat o por correo', onclick: () => acciones.copiarResumen(id) },
          'Copiar resumen',
        ),
        h(
          'button',
          { type: 'button', class: 'enlace duplicar', title: sinReorganizar ?? 'Crea una copia justo debajo, con todo lo que cuelga de él, para usarlo como plantilla. Nace sin nada hecho ni despriorizado.', disabled: Boolean(sinReorganizar), onclick: () => acciones.duplicar(id) },
          'Duplicar',
        ),
        fueraDeGestion && h('button', { type: 'button', class: 'enlace ver-en-gestion', title: 'Ir a este entregable en la tabla de Gestión', onclick: () => acciones.irAGestion(id) }, 'Ver en Gestión'),
      ),
      botonDeEsconder(acciones),
    ),
    campo('Nombre', c.nombre()),
    // Lo que más se consulta va arriba: si está hecho, quién, qué tag, de qué se trata, de qué depende y de dónde cuelga.
    campoDeEstado(id, c, contexto),
    campoDeFocos(id, c, contexto),
    campoDePersonas(id, contexto),
    campoDeTag(id, contexto),
    campoDeNota(id, contexto),
    campo(
      'Depende de',
      [
        e.dependeDe.length > 0 &&
          h(
            'ul',
            { class: 'dependencias' },
            e.dependeDe.map((d) =>
              h(
                'li',
                estadoDeDependencia(porId.get(d)),
                h('span', { class: 'dependencia-nombre', title: conRuta(d) }, nombreDe(indice.porId.get(d))),
                h('button', {
                  type: 'button',
                  class: 'boton-fila',
                  title: 'Quitar la dependencia',
                  'aria-label': 'Quitar la dependencia',
                  onclick: () => acciones.quitarDependencia(id, d),
                }, '✕'),
              ),
            ),
          ),
        buscadorDeEntregable({
          ...buscador,
          clave: `detalle:${id}:dependencia`,
          etiqueta: 'Agregar dependencia',
          valor: '',
          marcador: 'Agregar dependencia…',
          // Se buscan en el documento entero, para que lo oculto también cuente al evitar bloqueos circulares; se ofrecen solo las que se ven.
          candidatos: () => candidatosADependencia(estado.doc.entregables, id).filter((d) => porId.has(d)),
          vaciarAlElegir: true,
          alElegir: (d) => acciones.agregarDependencia(id, d),
        }),
      ],
      info.bloqueoHeredado.length > 0
        ? `Bloqueado también por lo que esperan sus ancestros: ${info.bloqueoHeredado.map((d) => nombreDe(indice.porId.get(d))).join(', ')}.`
        : 'Lo que tiene que estar hecho antes. Mientras siga pendiente, este entregable y lo que cuelga de él quedan bloqueados.',
    ),
    dependientes.length > 0 &&
      campo('Bloquea a', h('ul', { class: 'dependencias' }, dependientes.map((otro) => h('li', h('span', { class: 'dependencia-nombre', title: conRuta(otro.id) }, nombreDe(otro)))))),
    campo(
      'Padre',
      buscadorDeEntregable({
        ...buscador,
        clave: `detalle:${id}:padre`,
        etiqueta: 'Padre',
        // Enseña el padre actual; al entrar se selecciona para escribir encima.
        valor: e.padre === null ? '' : nombreDe(indice.porId.get(e.padre)),
        marcador: e.padre === null ? '(ninguno: es raíz)' : 'Buscar el padre…',
        titulo: sinReorganizar ?? (e.padre === null ? 'Es raíz' : conRuta(e.padre)),
        deshabilitado: Boolean(sinReorganizar),
        candidatos: () => candidatosAPadre(lista, id),
        fija: { texto: '(ninguno: es raíz)', valor: null },
        alElegir: (p) => acciones.cambiarPadre(id, p),
      }),
      sinReorganizar ?? 'Cambiar de padre mueve también todo lo que cuelga de él.',
    ),
    // Lo que se consulta menos va plegado. La criticidad, la urgencia y los días
    // también están en la fila. El estado no: va arriba, a la vista. El plegable
    // se abre solo si algo pide el foco dentro de él (ver `darFoco` en app.js).
    h(
      'details',
      {
        class: 'detalle-plegable',
        open: estado.ui.detalleAbierto,
        ontoggle: (evento) => acciones.abrirDetalle(evento.target.open),
      },
      h('summary', e.padre === null ? 'Criticidad, urgencia, días, fechas, privada y separador' : 'Criticidad, urgencia, días y fechas'),
      // Solo una raíz se marca como privada o lleva separador: las dos marcas son de la raíz entera.
      e.padre === null &&
        h(
          'div',
          { class: 'campo' },
          h('label', { class: 'campo-en-linea junto-a-su-ayuda' }, c.privado(), 'Privada'),
          h('p', { class: 'ayuda' }, QUE_ES_PRIVADA),
        ),
      e.padre === null &&
        h(
          'div',
          { class: 'campo' },
          h('label', { class: 'campo-en-linea junto-a-su-ayuda' }, c.separador(), 'Separador debajo'),
          h('p', { class: 'ayuda' }, QUE_ES_SEPARADOR),
        ),
      campo('Criticidad', c.criticidad(), textoDeOrigen(indice, e, info)),
      campo('Urgencia', c.urgencia(), e.urgencia ? DEFINICION_URGENCIA[e.urgencia] : 'Sin definir. No se hereda.'),
      campo(info.esHoja ? 'Días que faltan' : 'Días objetivo', c.dias(), ayudaDeDias(e, info, estado.ahora)),
      info.esHoja &&
        campo(
          'Estimación inicial',
          c.estimacion(),
          'Lo que se estimó al principio. Se fija sola la primera vez que la hoja tiene días y no cambia al poner al día lo que falta. Con ella cuenta la hoja cuando está hecha.',
        ),
      // La duración tiene su propio campo justo debajo.
      !info.esHoja && campo('Suma de lo que cuelga', h('div', { class: 'celda-suma' }, c.suma({ conDuracion: false }), c.incompleto())),
      campoDeDuracion(id, contexto),
      campoDeTamano(id, contexto),
      h(
        'div',
        { class: 'campo' },
        h('label', { class: 'campo-en-linea junto-a-su-ayuda' }, c.paralelizable(), 'Paralelizable'),
        h('p', { class: 'ayuda' }, QUE_ES_PARALELIZABLE[info.esHoja ? 'hoja' : 'rama'], info.pendiente && e.paralelizable && !info.enParalelo && h('strong', ` ${PARALELIZABLE_EN_FILA}`)),
      ),
      campoDeInicio(id, contexto),
      campoDeFecha(id, contexto),
      campoDeCamino(id, contexto),
    ),
    h('div', { class: 'detalle-pie' }, h('button', { type: 'button', class: 'peligro', title: sinReorganizar, disabled: Boolean(sinReorganizar), onclick: () => acciones.eliminar(id) }, info.esHoja ? 'Eliminar' : 'Eliminar…')),
  );
  // El campo de un buscador con el foco no recibe su valor al repintar, y su lista abierta sigue al campo.
  despuesDePintar();
}
