// Vista Gestión: tabla-árbol editable y panel de detalle del entregable seleccionado.

import { candidatosADependencia, candidatosAPadre } from '/lib/arbol.js';
import { DEFINICION_CRITICIDAD, DEFINICION_URGENCIA, ETIQUETAS, NIVELES, pesoNivel } from '/lib/reglas.js';
import { formatoDias, textoSuma } from '/lib/sumas.js';
import { h, pintarEn } from './dom.js';
import { clasesDeCriticidad, nombreDe, origenDeCriticidad, rutaDe, tituloDeCriticidad } from './piezas.js';

const DE_MAYOR_A_MENOR = [...NIVELES].reverse();

const MOTIVO_DE_HECHO = {
  heredado: 'Hecho porque un ancestro está marcado como hecho.',
  hijos: 'Hecho porque todos sus hijos lo están.',
};

const alPulsarEnter = (evento) => {
  if (evento.key === 'Enter') evento.target.blur();
};

/** Controles de un entregable; los usan la fila y el panel, cada uno con su prefijo de foco. */
function controles(id, prefijo, { estado, acciones }) {
  const { indice, porId } = estado.derivados;
  const e = indice.porId.get(id);
  const info = porId.get(id);
  const heredada = e.padre === null ? null : porId.get(e.padre).criticidad.valor;
  const foco = (campo) => ({ foco: `${prefijo}:${id}:${campo}` });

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
        oninput: (evento) => acciones.actualizar(id, { nombre: evento.target.value }, { silencioso: true }),
        onchange: acciones.repintar,
        onkeydown: alPulsarEnter,
      }),

    hecho: () =>
      h('input', {
        class: 'casilla-hecho',
        type: 'checkbox',
        checked: info.hecho,
        disabled: info.motivoHecho === 'heredado' || info.motivoHecho === 'hijos',
        title: MOTIVO_DE_HECHO[info.motivoHecho] ?? 'Marcar como hecho',
        'aria-label': 'Hecho',
        dataset: foco('hecho'),
        onchange: (evento) => acciones.actualizar(id, { hecho: evento.target.checked }),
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

    dias: () =>
      h('input', {
        class: ['dias', info.esHoja ? 'estimado' : 'objetivo'],
        type: 'number',
        min: '0',
        step: 'any',
        value: e.dias ?? '',
        placeholder: info.esHoja ? 'sin estimar' : 'objetivo',
        title: info.esHoja ? 'Estimado, en días de esfuerzo' : 'Objetivo o aproximado, en días. No entra en la suma.',
        'aria-label': info.esHoja ? 'Días estimados' : 'Días objetivo',
        dataset: foco('dias'),
        onkeydown: alPulsarEnter,
        onchange: (evento) => {
          const campo = evento.target;
          const texto = campo.value.trim();
          if (campo.validity.badInput || (texto !== '' && !(Number(texto) >= 0))) {
            acciones.avisar('Los días deben ser un número mayor o igual a 0.');
            campo.value = e.dias ?? '';
            return;
          }
          acciones.actualizar(id, { dias: texto === '' ? null : Number(texto) });
        },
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

    suma: () => [
      h('span', { class: 'suma' }, textoSuma(info.suma)),
      info.suma.hechos > 0 && h('span', { class: 'suma-hechos' }, ` · ${formatoDias(info.suma.hechos)} hechos`),
    ],
  };
}

function botonDeFila(texto, titulo, alPulsar, deshabilitado = false) {
  return h(
    'button',
    {
      type: 'button',
      class: 'boton-fila',
      title: titulo,
      'aria-label': titulo,
      disabled: deshabilitado,
      onclick: (evento) => {
        evento.stopPropagation();
        alPulsar();
      },
    },
    texto,
  );
}

function fila(id, contexto, filtroActivo) {
  const { estado, acciones } = contexto;
  const { indice, porId } = estado.derivados;
  const e = indice.porId.get(id);
  const info = porId.get(id);
  const c = controles(id, 'fila', contexto);
  const colapsado = !filtroActivo && estado.ui.colapsadosGestion.has(id);
  const hermanos = indice.hijos.get(e.padre);
  const bloqueos = [...info.bloqueadoPor, ...info.bloqueoHeredado].map((d) => nombreDe(indice.porId.get(d)));

  return h(
    'tr',
    {
      class: [
        'fila',
        info.esHoja ? 'hoja' : 'rama',
        info.profundidad === 0 && 'raiz',
        info.hecho && 'hecho',
        !estado.filtrado.coincidencias.has(id) && 'contexto',
        estado.seleccion === id && 'seleccionada',
      ],
      dataset: { id },
      onclick: () => acciones.seleccionar(id),
      onfocusin: () => acciones.seleccionar(id),
    },
    h(
      'td',
      { class: 'c-nombre' },
      h(
        'div',
        { class: 'celda-nombre', style: { '--nivel': String(info.profundidad) } },
        info.esHoja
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
            ),
        c.hecho(),
        c.nombre(),
        info.bloqueado && h('span', { class: 'marca bloqueado', title: `Espera a: ${bloqueos.join(', ')}` }, 'bloqueado'),
        e.nota.trim() && h('span', { class: 'marca con-nota', title: `Nota: ${e.nota.trim()}`, 'aria-label': 'Tiene nota' }, '✎'),
      ),
    ),
    h('td', { class: 'c-criticidad' }, c.criticidad()),
    h('td', { class: 'c-urgencia' }, c.urgencia()),
    h('td', { class: 'c-dias' }, c.dias()),
    h('td', { class: 'c-suma' }, info.esHoja ? null : c.suma()),
    h('td', { class: 'c-incompleto' }, info.esHoja ? null : c.incompleto('incompleto')),
    h(
      'td',
      { class: 'c-acciones' },
      botonDeFila('+ hijo', 'Crear un hijo', () => acciones.crearHijo(id)),
      botonDeFila('↑', 'Subir entre sus hermanos', () => acciones.mover(id, -1), hermanos[0] === id),
      botonDeFila('↓', 'Bajar entre sus hermanos', () => acciones.mover(id, 1), hermanos.at(-1) === id),
      botonDeFila('✕', 'Eliminar', () => acciones.eliminar(id)),
    ),
  );
}

function pintarTabla(tabla, contexto) {
  const { estado } = contexto;
  const { indice } = estado.derivados;
  const { visibles } = estado.filtrado;
  // Con un filtro puesto se muestra todo lo que coincide, sin plegar.
  const filtroActivo = estado.ui.filtro !== 'todos';

  const filas = [];
  const recorrer = (id) => {
    if (!visibles.has(id)) return;
    filas.push(fila(id, contexto, filtroActivo));
    if (filtroActivo || !estado.ui.colapsadosGestion.has(id)) indice.hijos.get(id).forEach(recorrer);
  };
  indice.hijos.get(null).forEach(recorrer);

  if (filas.length === 0) {
    const vacio = indice.porId.size === 0;
    pintarEn(
      tabla,
      h(
        'p',
        { class: 'vacio' },
        vacio ? 'Todavía no hay entregables. Crea el primero con «+ Raíz».' : 'Ningún entregable coincide con el filtro.',
      ),
    );
    return;
  }

  pintarEn(
    tabla,
    h(
      'table',
      { class: 'tabla' },
      h(
        'thead',
        h(
          'tr',
          h('th', { class: 'c-nombre' }, 'Entregable'),
          h('th', { class: 'c-criticidad' }, 'Criticidad'),
          h('th', { class: 'c-urgencia' }, 'Urgencia'),
          h('th', { class: 'c-dias', title: 'En una hoja, el estimado. En un padre, un objetivo que no se suma.' }, 'Días'),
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

function pintarDetalle(detalle, contexto) {
  const { estado, acciones } = contexto;
  const { indice, porId } = estado.derivados;
  const id = estado.seleccion;
  if (!id || !indice.porId.has(id)) {
    pintarEn(detalle, h('p', { class: 'vacio' }, 'Selecciona un entregable para ver su nota, sus dependencias y moverlo a otro padre.'));
    return;
  }

  const lista = estado.doc.entregables;
  const e = indice.porId.get(id);
  const info = porId.get(id);
  const c = controles(id, 'detalle', contexto);
  const ruta = rutaDe(indice, id);
  const tipo = e.padre === null ? (info.esHoja ? 'Raíz sin hijos' : 'Raíz') : info.esHoja ? 'Hoja' : 'Rama';
  const conRuta = (otro) => [...rutaDe(indice, otro), nombreDe(indice.porId.get(otro))].join(' › ');
  const dependientes = lista.filter((otro) => otro.dependeDe.includes(id));

  pintarEn(
    detalle,
    h('p', { class: 'detalle-ruta' }, h('span', { class: 'detalle-tipo' }, tipo), ruta.length > 0 && ` · ${ruta.join(' › ')}`),
    campo('Nombre', c.nombre()),
    h('label', { class: 'campo-en-linea' }, c.hecho(), 'Hecho', MOTIVO_DE_HECHO[info.motivoHecho] && h('span', { class: 'ayuda' }, ` — ${MOTIVO_DE_HECHO[info.motivoHecho]}`)),
    campo('Criticidad', c.criticidad(), textoDeOrigen(indice, e, info)),
    campo('Urgencia', c.urgencia(), e.urgencia ? DEFINICION_URGENCIA[e.urgencia] : 'Sin definir. No se hereda.'),
    campo(
      info.esHoja ? 'Días estimados' : 'Días objetivo',
      c.dias(),
      info.esHoja ? 'Días de esfuerzo. Sin estimado, la hoja cuenta como no definida y no suma.' : 'Aproximado u objetivo deseable. No entra en la suma.',
    ),
    !info.esHoja && campo('Suma de lo que cuelga', h('div', { class: 'celda-suma' }, c.suma(), c.incompleto())),
    campo(
      'Nota',
      h('textarea', {
        class: 'nota',
        rows: '4',
        dataset: { foco: `detalle:${id}:nota` },
        oninput: (evento) => acciones.actualizar(id, { nota: evento.target.value }, { silencioso: true }),
        onchange: acciones.repintar,
      }, e.nota),
    ),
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
                h('span', { class: ['dependencia-estado', porId.get(d).hecho ? 'hecha' : 'pendiente'] }, porId.get(d).hecho ? '✓ hecho' : 'pendiente'),
                h('span', { class: 'dependencia-nombre', title: conRuta(d) }, nombreDe(indice.porId.get(d))),
                h('button', {
                  type: 'button',
                  class: 'boton-fila',
                  title: 'Quitar la dependencia',
                  'aria-label': 'Quitar la dependencia',
                  onclick: () => acciones.actualizar(id, { dependeDe: e.dependeDe.filter((x) => x !== d) }),
                }, '✕'),
              ),
            ),
          ),
        h(
          'select',
          {
            class: 'selector',
            'aria-label': 'Agregar dependencia',
            dataset: { foco: `detalle:${id}:dependencia` },
            onchange: (evento) => evento.target.value && acciones.actualizar(id, { dependeDe: [...e.dependeDe, evento.target.value] }),
          },
          h('option', { value: '' }, 'Agregar dependencia…'),
          candidatosADependencia(lista, id).map((d) => h('option', { value: d }, conRuta(d))),
        ),
      ],
      info.bloqueoHeredado.length > 0
        ? `Bloqueado también por lo que esperan sus ancestros: ${info.bloqueoHeredado.map((d) => nombreDe(indice.porId.get(d))).join(', ')}.`
        : 'Lo que tiene que estar hecho antes. Mientras no lo esté, este entregable y lo que cuelga de él quedan bloqueados.',
    ),
    dependientes.length > 0 &&
      campo('Bloquea a', h('ul', { class: 'dependencias' }, dependientes.map((otro) => h('li', h('span', { class: 'dependencia-nombre', title: conRuta(otro.id) }, nombreDe(otro)))))),
    campo(
      'Padre',
      h(
        'select',
        {
          class: 'selector',
          'aria-label': 'Padre',
          dataset: { foco: `detalle:${id}:padre` },
          onchange: (evento) => acciones.cambiarPadre(id, evento.target.value || null),
        },
        h('option', { value: '', selected: e.padre === null }, '(ninguno: es raíz)'),
        candidatosAPadre(lista, id).map((p) =>
          h('option', { value: p, selected: e.padre === p }, `${'   '.repeat(porId.get(p).profundidad)}${nombreDe(indice.porId.get(p))}`),
        ),
      ),
      'Cambiar de padre mueve también todo lo que cuelga de él.',
    ),
    h('div', { class: 'detalle-pie' }, h('button', { type: 'button', class: 'peligro', onclick: () => acciones.eliminar(id) }, 'Eliminar…')),
  );
}

export function pintarGestion({ tabla, detalle }, contexto) {
  pintarTabla(tabla, contexto);
  pintarDetalle(detalle, contexto);
}
