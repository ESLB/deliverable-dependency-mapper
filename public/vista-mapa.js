// Vista Mapa: el árbol dibujado de izquierda a derecha, con las dependencias
// como flechas. Las tarjetas no se editan ni se arrastran: al seleccionar una,
// se edita en el panel de detalle, el mismo de Gestión, que app.js pone al lado.

import { ancestros, descendientes } from '/lib/arbol.js';
import { hayFiltro } from '/lib/filtros.js';
import { esRaizPrivada } from '/lib/privado.js';
import { raicesConBarraEncima } from '/lib/separadores.js';
import { formatoDias, textoSuma } from '/lib/sumas.js';
import { h, pintarEn, s } from './dom.js';
import { QUE_ES_PRIVADA, chipDeFecha, chipDeUrgencia, clasesDeCriticidad, duracionQueMostrar, estaResaltado, inicialesDePersonas, nombreDe, numeroDePrioridad, pastillaDeCriticidad, senalDelFoco, sumaCorta, textoDelFoco } from './piezas.js';

// Medidas del dibujo, en píxeles a escala 1. Las de la tarjeta deben coincidir con `.nodo` en estilos.css.
const ANCHO = 264;
const ALTO = 80;
const SEPARACION_X = 76;
const SEPARACION_Y = 14;
const SEPARACION_ENTRE_RAICES = 34;
/** Lo que se suma a la separación entre dos grupos de raíces (ver lib/separadores.js); la barra va en medio. */
const SEPARACION_ENTRE_GRUPOS = 46;
const HOLGURA_DERECHA = 70;
const MARGEN = 24;
const ALTURA_DE_FLECHA = 0.74;
const ZOOM_MINIMO = 0.25;
const ZOOM_MAXIMO = 2;
const UMBRAL_DE_ARRASTRE = 4;
/** Lo que se deja entre la tarjeta seleccionada y el borde del mapa al moverlo para enseñarla. */
const AIRE_A_LA_VISTA = 16;

const limitar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor));

export function crearMapa(seccion, { acciones }) {
  const lienzo = h('div', { class: 'mapa-lienzo' });
  const marco = h('div', { class: 'mapa-marco' }, lienzo);

  let camara = { x: MARGEN, y: MARGEN, k: 1 };
  let tamano = { ancho: 0, alto: 0 };
  let encuadrado = false;
  /** El foco activo si estaba puesto al encuadrar, o false: al ponerlo, quitarlo o cambiarlo, lo que se ve es otro y se vuelve a encuadrar. */
  let focoEncuadrado = false;
  /** Entregable bajo el puntero; si no hay, se resalta el seleccionado. */
  let sobre = null;
  let ultimo = null;
  /** La tarjeta seleccionada, dónde está y el tamaño del mapa en el último pintado (ver `seleccionadaALaVista`). */
  let vistazo = '';
  /** La tarjeta del último clic, mientras el siguiente puede ser el segundo de un doble clic. */
  let tarjetaDelClic = null;

  // --- Cámara -------------------------------------------------------------

  function aplicarCamara() {
    lienzo.style.transform = `translate(${camara.x}px, ${camara.y}px) scale(${camara.k})`;
  }

  function acercar(factor, clienteX, clienteY) {
    const caja = marco.getBoundingClientRect();
    const px = (clienteX ?? caja.left + caja.width / 2) - caja.left;
    const py = (clienteY ?? caja.top + caja.height / 2) - caja.top;
    const k = limitar(camara.k * factor, ZOOM_MINIMO, ZOOM_MAXIMO);
    camara = { k, x: px - ((px - camara.x) * k) / camara.k, y: py - ((py - camara.y) * k) / camara.k };
    aplicarCamara();
  }

  /**
   * Mueve el mapa lo justo para que la tarjeta de `lugar` (en coordenadas del
   * dibujo) quede entera a la vista. Si no cabe, manda su esquina de arriba a la izquierda.
   */
  function traerALaVista({ x, y }) {
    const { width, height } = marco.getBoundingClientRect();
    if (!width) return;
    const ajuste = (inicio, largo, visible) => {
      if (inicio + largo > visible - AIRE_A_LA_VISTA) inicio = visible - AIRE_A_LA_VISTA - largo;
      return inicio < AIRE_A_LA_VISTA ? AIRE_A_LA_VISTA : inicio;
    };
    const izquierda = camara.x + x * camara.k;
    const arriba = camara.y + y * camara.k;
    camara.x += ajuste(izquierda, ANCHO * camara.k, width) - izquierda;
    camara.y += ajuste(arriba, ALTO * camara.k, height) - arriba;
    aplicarCamara();
  }

  /**
   * Deja a la vista la tarjeta seleccionada cuando cambia la selección, cuando
   * la tarjeta cambia de sitio (al editarla desde el detalle) o cuando cambia el
   * tamaño del mapa (al aparecer o esconderse el detalle). Si no cambió nada de
   * eso, el mapa se queda donde lo dejó quien lo arrastró.
   */
  function seleccionadaALaVista(seleccion, posicion) {
    const lugar = seleccion === null ? undefined : posicion.get(seleccion);
    const { width, height } = marco.getBoundingClientRect();
    const ahora = lugar ? `${seleccion}|${lugar.x}|${lugar.y}|${width}|${height}` : '';
    if (ahora !== vistazo && lugar) traerALaVista(lugar);
    vistazo = ahora;
  }

  /** 'ancho': que quepa a lo ancho sin achicar demasiado. 'todo': que quepa entero. */
  function encuadrar(modo) {
    const { width, height } = marco.getBoundingClientRect();
    if (!width || !tamano.ancho) return false;
    const porAncho = (width - 2 * MARGEN) / tamano.ancho;
    const porAlto = (height - 2 * MARGEN) / tamano.alto;
    if (modo === 'todo') {
      const k = limitar(Math.min(porAncho, porAlto), ZOOM_MINIMO, 1);
      camara = { k, x: Math.max(MARGEN, (width - tamano.ancho * k) / 2), y: MARGEN };
    } else {
      camara = { k: limitar(porAncho, 0.6, 1), x: MARGEN, y: MARGEN };
    }
    aplicarCamara();
    return true;
  }

  marco.addEventListener(
    'wheel',
    (evento) => {
      evento.preventDefault();
      if (evento.ctrlKey || evento.metaKey) {
        acercar(Math.exp(-evento.deltaY * 0.0025), evento.clientX, evento.clientY);
        return;
      }
      camara.x -= evento.shiftKey ? evento.deltaY : evento.deltaX;
      camara.y -= evento.shiftKey ? 0 : evento.deltaY;
      aplicarCamara();
    },
    { passive: false },
  );

  let arrastre = null;
  let huboArrastre = false;
  marco.addEventListener('pointerdown', (evento) => {
    if (evento.button !== 0) return;
    arrastre = { x: evento.clientX, y: evento.clientY, camaraX: camara.x, camaraY: camara.y, activo: false };
    huboArrastre = false;
  });
  marco.addEventListener('pointermove', (evento) => {
    if (!arrastre) return;
    const dx = evento.clientX - arrastre.x;
    const dy = evento.clientY - arrastre.y;
    if (!arrastre.activo) {
      if (Math.hypot(dx, dy) < UMBRAL_DE_ARRASTRE) return;
      arrastre.activo = true;
      huboArrastre = true;
      marco.setPointerCapture(evento.pointerId);
      marco.classList.add('arrastrando');
    }
    camara.x = arrastre.camaraX + dx;
    camara.y = arrastre.camaraY + dy;
    aplicarCamara();
  });
  const soltar = () => {
    arrastre = null;
    marco.classList.remove('arrastrando');
  };
  marco.addEventListener('pointerup', soltar);
  marco.addEventListener('pointercancel', soltar);
  // Un clic en el fondo quita la selección; el que termina un arrastre no cuenta.
  marco.addEventListener('click', (evento) => {
    if (huboArrastre) return;
    if (!evento.target.closest('.nodo')) acciones.seleccionar(null);
  });

  // El doble clic en una tarjeta lleva a Gestión. No se usa `dblclick`, que va
  // adonde cae el segundo clic: el primero selecciona, aparece el detalle, el
  // mapa se estrecha y la tarjeta puede moverse para seguir a la vista, así que
  // el segundo puede caer en otra tarjeta o en un control del detalle. Se mira
  // la cuenta de clics y, si es el segundo tras uno en una tarjeta, no actúa
  // donde cae: ni enfoca, ni abre un desplegable, ni marca una casilla.
  const esSegundoClic = (evento) => evento.detail === 2 && tarjetaDelClic !== null && !seccion.hidden;
  window.addEventListener('mousedown', (evento) => {
    if (esSegundoClic(evento)) evento.preventDefault();
  }, true);
  window.addEventListener('click', (evento) => {
    if (!esSegundoClic(evento)) {
      // La tarjeta, si el clic es en una, la anota al llegarle (ver `tarjeta`).
      tarjetaDelClic = null;
      return;
    }
    const id = tarjetaDelClic;
    tarjetaDelClic = null;
    evento.preventDefault();
    evento.stopPropagation();
    acciones.irAGestion(id);
  }, true);

  // --- Herramientas y leyenda --------------------------------------------

  const boton = (texto, titulo, alPulsar) => h('button', { type: 'button', title: titulo, 'aria-label': titulo, onclick: alPulsar }, texto);

  const herramientas = h(
    'div',
    { class: 'mapa-herramientas' },
    boton('−', 'Alejar', () => acercar(1 / 1.25)),
    boton('+', 'Acercar', () => acercar(1.25)),
    boton('Ver todo', 'Encuadrar el mapa entero', () => encuadrar('todo')),
    boton('Expandir todo', 'Expandir todas las ramas', () => acciones.colapsarEnMapa([])),
    boton('Contraer todo', 'Dejar solo las raíces', () => {
      const { indice } = ultimo.estado.derivados;
      acciones.colapsarEnMapa([...indice.porId.keys()].filter((id) => indice.hijos.get(id).length > 0));
    }),
    h(
      'div',
      { class: 'leyenda', 'aria-label': 'Leyenda' },
      h('span', { class: 'leyenda-pieza' }, h('span', { class: 'pastilla crit-alta propia' }, 'Alta'), 'criticidad propia'),
      h('span', { class: 'leyenda-pieza' }, h('span', { class: 'pastilla crit-alta heredada' }, '↳ Alta'), 'heredada'),
      h(
        'span',
        { class: 'leyenda-pieza' },
        s('svg', { class: 'leyenda-flecha', width: '34', height: '10', viewBox: '0 0 34 10' }, s('path', { class: 'dependencia', d: 'M1 5H26' }), s('path', { class: 'leyenda-punta', d: 'M25 1L33 5L25 9z' })),
        'A → B: B espera a A',
      ),
      h('span', { class: 'leyenda-ayuda' }, 'Arrastra para mover · Ctrl + rueda para acercar · doble clic para ir a Gestión'),
    ),
  );

  seccion.append(herramientas, h('div', { class: 'mapa-cuerpo' }, marco));

  // --- Dibujo --------------------------------------------------------------

  function marcarRelacionados() {
    const foco = sobre ?? ultimo?.estado.seleccion ?? null;
    const relacionados = new Set();
    for (const trazo of lienzo.querySelectorAll('path.dependencia')) {
      const toca = foco !== null && (trazo.dataset.de === foco || trazo.dataset.a === foco);
      trazo.classList.toggle('resaltada', toca);
      if (toca) relacionados.add(trazo.dataset.de).add(trazo.dataset.a);
    }
    lienzo.classList.toggle('con-foco', relacionados.size > 0);
    for (const nodo of lienzo.querySelectorAll('.nodo')) nodo.classList.toggle('relacionado', relacionados.has(nodo.dataset.id));
  }

  function tarjeta(id, { x, y }, colapsado, { estado }) {
    const { indice, porId } = estado.derivados;
    const e = indice.porId.get(id);
    const info = porId.get(id);
    const nombre = nombreDe(e);
    const pendienteSinEstimar = info.esHoja && info.pendiente && e.dias === null;
    const tag = estado.tags.get(e.tag);

    let pie;
    if (info.despriorizado) pie = info.suma.despriorizados > 0 ? `despriorizado · ${formatoDias(info.suma.despriorizados)}` : 'despriorizado';
    else if (info.hecho) pie = info.suma.hechos > 0 ? `hecho · ${formatoDias(info.suma.hechos)}` : 'hecho';
    else if (info.esHoja) pie = e.dias === null ? 'sin estimar' : formatoDias(e.dias);
    else pie = sumaCorta(info.suma);

    return h(
      'div',
      {
        class: [
          'nodo',
          ...clasesDeCriticidad(info.criticidad),
          info.esHoja ? 'hoja' : 'rama',
          info.hecho && 'hecho',
          info.despriorizado && 'despriorizado',
          pendienteSinEstimar && 'sin-estimar',
          !estado.filtrado.coincidencias.has(id) && 'contexto',
          estado.seleccion === id && 'seleccionado',
          // Con el foco puesto, lo marcado en el activo lleva el borde más grueso y del acento, y el nombre en negrita.
          estaResaltado(estado, id) && 'enfocado',
          tag && 'con-tag',
        ],
        // La tarjeta toma el color de su tag, como la fila en Gestión; sin tag, el mismo gris tenue.
        style: { left: `${x}px`, top: `${y}px`, ...(tag && { '--tag': tag.color }) },
        dataset: { id },
        tabindex: '0',
        role: 'button',
        onclick: (evento) => {
          // El segundo clic de un doble clic no llega aquí (ver `esSegundoClic`).
          tarjetaDelClic = evento.detail === 1 ? id : null;
          acciones.seleccionar(id);
        },
        onkeydown: (evento) => {
          if (evento.target !== evento.currentTarget || (evento.key !== 'Enter' && evento.key !== ' ')) return;
          evento.preventDefault();
          acciones.seleccionar(id);
        },
        onpointerenter: () => {
          sobre = id;
          marcarRelacionados();
        },
        onpointerleave: () => {
          sobre = null;
          marcarRelacionados();
        },
      },
      h('span', { class: 'nodo-banda' }),
      h(
        'div',
        { class: 'nodo-cabecera' },
        // El número de prioridad, justo antes del nombre, como en Gestión.
        numeroDePrioridad(estado, id),
        h('div', { class: 'nodo-nombre', title: nombre }, info.hecho && h('span', { class: 'visto' }, '✓ '), nombre),
        senalDelFoco(id, estado),
        chipDeFecha(e, estado.plazos.get(id), estado.ahora),
      ),
      h(
        'div',
        { class: 'nodo-etiquetas' },
        pastillaDeCriticidad(info.criticidad),
        chipDeUrgencia(e.urgencia),
        info.bloqueado && h('span', { class: 'marca bloqueado' }, 'bloqueado'),
        esRaizPrivada(e) && h('span', { class: 'marca privado', title: QUE_ES_PRIVADA }, 'privada'),
      ),
      h(
        'div',
        { class: 'nodo-pie' },
        h('span', { class: 'nodo-suma', title: info.esHoja ? pie : [textoSuma(info.suma), duracionQueMostrar(info)].filter(Boolean).join(' · ') }, pie),
        !info.esHoja && info.pendiente && e.desgloseIncompleto && h('span', { class: 'marca incompleto' }, 'incompleto'),
        inicialesDePersonas(info.personas, estado.nombresDePersonas),
      ),
      !info.esHoja &&
        h(
          'button',
          {
            type: 'button',
            class: 'nodo-alternar',
            disabled: hayFiltro(estado.ui),
            title: colapsado ? 'Expandir' : 'Contraer',
            'aria-label': colapsado ? 'Expandir' : 'Contraer',
            'aria-expanded': String(!colapsado),
            // No llega a la tarjeta: ni la selecciona ni cuenta para el doble clic.
            onclick: (evento) => {
              evento.stopPropagation();
              acciones.alternar('colapsadosMapa', id);
            },
          },
          colapsado ? `+${descendientes(indice, id).length}` : '−',
        ),
    );
  }

  function pintar(contexto) {
    ultimo = contexto;
    const { estado } = contexto;
    const { indice, porId } = estado.derivados;
    const { visibles } = estado.filtrado;
    // Con un filtro o una búsqueda se muestra todo lo que coincide, sin plegar.
    const filtroActivo = hayFiltro(estado.ui);
    const colapsado = (id) => !filtroActivo && estado.ui.colapsadosMapa.has(id);
    const hijosVisibles = (id) => indice.hijos.get(id).filter((hijo) => visibles.has(hijo));

    // Colocación: cada hoja visible ocupa una franja; un padre queda centrado entre sus hijos.
    const posicion = new Map();
    let cursor = 0;
    let profundidadMaxima = 0;
    const colocar = (id, profundidad) => {
      profundidadMaxima = Math.max(profundidadMaxima, profundidad);
      const hijos = colapsado(id) ? [] : hijosVisibles(id);
      let y;
      if (hijos.length === 0) {
        y = cursor;
        cursor += ALTO + SEPARACION_Y;
      } else {
        const alturas = hijos.map((hijo) => colocar(hijo, profundidad + 1));
        y = (alturas[0] + alturas.at(-1)) / 2;
      }
      posicion.set(id, { x: profundidad * (ANCHO + SEPARACION_X), y });
      return y;
    };
    // Entre grupos de raíces, más aire y una barra sólida a lo ancho. Como en Gestión, se
    // decide con el documento entero para que lo oculto no deshaga los grupos.
    const conBarra = raicesConBarraEncima(estado.doc.entregables, visibles);
    /** Altura de cada línea entre grupos: a medio camino entre el final de un grupo y el principio del siguiente. */
    const lineas = [];
    for (const raiz of hijosVisibles(null)) {
      if (conBarra.has(raiz)) {
        const finDelAnterior = cursor - SEPARACION_ENTRE_RAICES - SEPARACION_Y;
        cursor += SEPARACION_ENTRE_GRUPOS;
        lineas.push((finDelAnterior + cursor) / 2);
      }
      colocar(raiz, 0);
      cursor += SEPARACION_ENTRE_RAICES;
    }

    if (posicion.size === 0) {
      tamano = { ancho: 0, alto: 0 };
      const enfocado = textoDelFoco(estado);
      let mensaje = 'Ningún entregable coincide con el filtro o la búsqueda.';
      // Con foco, sin filtro ni búsqueda, solo «Solo pendientes» puede dejarlo vacío.
      if (enfocado) mensaje = hayFiltro(estado.ui) ? `Nada de ${enfocado} coincide con el filtro o la búsqueda.` : `En ${enfocado} no queda nada pendiente.`;
      if (indice.porId.size === 0) mensaje = 'Todavía no hay entregables. Créalos en Gestión.';
      pintarEn(lienzo, h('p', { class: 'vacio' }, mensaje));
      vistazo = '';
      return;
    }
    tamano = {
      ancho: (profundidadMaxima + 1) * (ANCHO + SEPARACION_X) - SEPARACION_X + HOLGURA_DERECHA,
      alto: cursor - SEPARACION_Y - SEPARACION_ENTRE_RAICES,
    };

    const trazos = lineas.map((y) => s('path', { class: 'separador-de-raices', d: `M0 ${y}H${tamano.ancho}` }));
    for (const [id, hasta] of posicion) {
      const padre = indice.porId.get(id).padre;
      if (padre === null) continue;
      const desde = posicion.get(padre);
      const x1 = desde.x + ANCHO;
      const y1 = desde.y + ALTO / 2;
      const y2 = hasta.y + ALTO / 2;
      const medio = (x1 + hasta.x) / 2;
      trazos.push(s('path', { class: 'jerarquia', d: `M${x1} ${y1}C${medio} ${y1} ${medio} ${y2} ${hasta.x} ${y2}` }));
    }

    // Una dependencia con un extremo dentro de una rama plegada se dibuja hasta esa rama.
    const dibujado = (id) => {
      if (!visibles.has(id)) return null;
      return posicion.has(id) ? id : (ancestros(indice, id).find((ancestro) => posicion.has(ancestro)) ?? null);
    };
    const yaDibujadas = new Set();
    for (const e of estado.docALaVista.entregables) {
      for (const dependencia of e.dependeDe) {
        const de = dibujado(dependencia);
        const a = dibujado(e.id);
        if (!de || !a || de === a || yaDibujadas.has(`${de}>${a}`)) continue;
        yaDibujadas.add(`${de}>${a}`);
        const p = posicion.get(de);
        const q = posicion.get(a);
        const x1 = p.x + ANCHO;
        const y1 = p.y + ALTO * ALTURA_DE_FLECHA;
        const y2 = q.y + ALTO * ALTURA_DE_FLECHA;
        let d;
        if (q.x > x1) {
          // El que espera está más a la derecha: la flecha entra por su borde izquierdo.
          const tiron = Math.max(40, (q.x - x1) / 2);
          d = `M${x1} ${y1}C${x1 + tiron} ${y1} ${q.x - tiron} ${y2} ${q.x} ${y2}`;
        } else {
          // Misma columna o más a la izquierda: rodea por la derecha y entra por el borde derecho.
          const x2 = q.x + ANCHO;
          const fuera = Math.max(x1, x2) + 30 + Math.min(34, Math.abs(y2 - y1) / 8);
          d = `M${x1} ${y1}C${fuera} ${y1} ${fuera} ${y2} ${x2} ${y2}`;
        }
        const pendiente = porId.get(dependencia).pendiente && porId.get(e.id).pendiente;
        trazos.push(s('path', { class: ['dependencia', pendiente ? 'pendiente' : 'resuelta'], d, 'marker-end': 'url(#punta)', dataset: { de, a } }));
      }
    }

    pintarEn(
      lienzo,
      s(
        'svg',
        { class: 'mapa-trazos', width: String(tamano.ancho), height: String(tamano.alto), viewBox: `0 0 ${tamano.ancho} ${tamano.alto}` },
        s('defs', s('marker', { id: 'punta', markerWidth: '8', markerHeight: '8', refX: '7', refY: '4', orient: 'auto', markerUnits: 'userSpaceOnUse' }, s('path', { d: 'M0 0L8 4L0 8z', fill: 'context-stroke' }))),
        trazos,
      ),
      [...posicion].map(([id, lugar]) => tarjeta(id, lugar, colapsado(id), contexto)),
    );

    // Como al abrir el mapa: a lo ancho, desde arriba a la izquierda. Si el foco
    // se puso, se quitó o, puesto, cambió de foco activo mientras se veía otra
    // vista, se encuadra al volver. Marcar o desmarcar con el foco puesto no mueve el mapa.
    const foco = estado.ui.focoPuesto && estado.ui.focoActivo;
    if (foco !== focoEncuadrado) encuadrado = false;
    if (!encuadrado) {
      encuadrado = encuadrar('ancho');
      if (encuadrado) focoEncuadrado = foco;
    }
    seleccionadaALaVista(estado.seleccion, posicion);
    marcarRelacionados();
  }

  return { pintar };
}
