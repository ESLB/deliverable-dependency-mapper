// Vista Mapa: el árbol dibujado de izquierda a derecha, con las dependencias
// como flechas. Es de solo lectura; para editar se salta a Gestión.

import { ancestros, descendientes } from '/lib/arbol.js';
import { hayFiltro } from '/lib/filtros.js';
import { esRaizPrivada } from '/lib/privado.js';
import { DEFINICION_CRITICIDAD, DEFINICION_URGENCIA, ETIQUETAS, estimacionDe } from '/lib/reglas.js';
import { formatoDias, textoSuma } from '/lib/sumas.js';
import { h, pintarEn, s } from './dom.js';
import { QUE_ES_PRIVADA, caminoQueMostrar, chipDeFecha, chipDeTag, chipDeUrgencia, clasesDeCriticidad, duracionQueMostrar, fechaQueMostrar, inicialesDePersonas, nombreDe, notaConFormato, origenDeCriticidad, pastillaDeCriticidad, rutaDe, sumaCorta, textoDeCadena, textoDePersonas, textoDeSolape, textoDeTodo } from './piezas.js';

// Medidas del dibujo, en píxeles a escala 1. Las de la tarjeta deben coincidir con `.nodo` en estilos.css.
const ANCHO = 264;
const ALTO = 80;
const SEPARACION_X = 76;
const SEPARACION_Y = 14;
const SEPARACION_ENTRE_RAICES = 34;
const HOLGURA_DERECHA = 70;
const MARGEN = 24;
const ALTURA_DE_FLECHA = 0.74;
const ZOOM_MINIMO = 0.25;
const ZOOM_MAXIMO = 2;
const UMBRAL_DE_ARRASTRE = 4;

const limitar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor));

export function crearMapa(seccion, { acciones }) {
  const lienzo = h('div', { class: 'mapa-lienzo' });
  const marco = h('div', { class: 'mapa-marco' }, lienzo);
  const ficha = h('aside', { class: 'mapa-ficha', 'aria-label': 'Entregable seleccionado', hidden: true });

  let camara = { x: MARGEN, y: MARGEN, k: 1 };
  let tamano = { ancho: 0, alto: 0 };
  let encuadrado = false;
  /** Entregable bajo el puntero; si no hay, se resalta el seleccionado. */
  let sobre = null;
  let ultimo = null;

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
      h('span', { class: 'leyenda-ayuda' }, 'Arrastra para mover · Ctrl + rueda para acercar · doble clic para editar'),
    ),
  );

  seccion.append(herramientas, h('div', { class: 'mapa-cuerpo' }, marco, ficha));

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
          tag && 'con-tag',
        ],
        // La tarjeta toma el color de su tag, como la fila en Gestión.
        style: { left: `${x}px`, top: `${y}px`, ...(tag && { '--tag': tag.color }) },
        dataset: { id },
        tabindex: '0',
        role: 'button',
        onclick: () => acciones.seleccionar(id),
        ondblclick: () => acciones.irAGestion(id),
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
        h('div', { class: 'nodo-nombre', title: nombre }, info.hecho && h('span', { class: 'visto' }, '✓ '), nombre),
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
            onclick: (evento) => {
              evento.stopPropagation();
              acciones.alternar('colapsadosMapa', id);
            },
            ondblclick: (evento) => evento.stopPropagation(),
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
    for (const raiz of hijosVisibles(null)) {
      colocar(raiz, 0);
      cursor += SEPARACION_ENTRE_RAICES;
    }

    if (posicion.size === 0) {
      tamano = { ancho: 0, alto: 0 };
      pintarEn(lienzo, h('p', { class: 'vacio' }, indice.porId.size === 0 ? 'Todavía no hay entregables. Créalos en Gestión.' : 'Ningún entregable coincide con el filtro o la búsqueda.'));
      pintarFicha(contexto);
      return;
    }
    tamano = {
      ancho: (profundidadMaxima + 1) * (ANCHO + SEPARACION_X) - SEPARACION_X + HOLGURA_DERECHA,
      alto: cursor - SEPARACION_Y - SEPARACION_ENTRE_RAICES,
    };

    const trazos = [];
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

    if (!encuadrado) encuadrado = encuadrar('ancho');
    marcarRelacionados();
    pintarFicha(contexto);
  }

  function dato(rotulo, ...valor) {
    return h('div', { class: 'ficha-dato' }, h('dt', rotulo), h('dd', valor));
  }

  function pintarFicha({ estado }) {
    const { indice, porId } = estado.derivados;
    const id = estado.seleccion;
    ficha.hidden = !id || !porId.has(id);
    if (ficha.hidden) return;

    const e = indice.porId.get(id);
    const info = porId.get(id);
    const nombres = (ids) => ids.map((otro) => nombreDe(indice.porId.get(otro))).join(', ');
    const ruta = rutaDe(indice, id);
    const { valor, origen } = info.criticidad;
    const heredadaDe = origen === 'heredada' ? ` de «${nombreDe(indice.porId.get(origenDeCriticidad(indice, id, valor)))}»` : '';
    const esperaA = [...info.bloqueadoPor, ...info.bloqueoHeredado];
    const dependientes = estado.docALaVista.entregables.filter((otro) => otro.dependeDe.includes(id)).map((otro) => otro.id);
    const camino = caminoQueMostrar(estado.derivados, id);
    const fecha = fechaQueMostrar(e, estado.plazos.get(id), estado.ahora);
    const estimacion = estimacionDe(e);
    const duracion = duracionQueMostrar(info);
    const solapes = estado.solapes.get(id) ?? [];
    let situacion = 'Pendiente';
    if (info.despriorizado) situacion = 'Despriorizado: ya no se tiene que hacer';
    else if (info.hecho) situacion = 'Hecho';
    else if (info.bloqueado) situacion = `Bloqueado: espera a ${nombres(esperaA)}`;

    pintarEn(
      ficha,
      h(
        'div',
        { class: 'ficha-cabecera' },
        h('h2', nombreDe(e)),
        h('button', { type: 'button', class: 'boton-fila', title: 'Cerrar', 'aria-label': 'Cerrar', onclick: () => acciones.seleccionar(null) }, '✕'),
      ),
      ruta.length > 0 && h('p', { class: 'detalle-ruta' }, ruta.join(' › ')),
      h(
        'dl',
        dato('Estado', situacion),
        esRaizPrivada(e) && dato('Privada', QUE_ES_PRIVADA),
        fecha && dato('Fecha tentativa', fecha.larga, fecha.plazo && h('br'), fecha.plazo && h('span', { class: ['plazo', fecha.estado] }, fecha.plazo)),
        dato('Criticidad', pastillaDeCriticidad(info.criticidad), valor ? ` ${origen}${heredadaDe}. ${DEFINICION_CRITICIDAD[valor]}` : null),
        dato('Urgencia', e.urgencia ? `${ETIQUETAS[e.urgencia]}. ${DEFINICION_URGENCIA[e.urgencia]}` : 'Sin definir'),
        estado.tags.has(e.tag) && dato('Tag', chipDeTag(estado.tags.get(e.tag))),
        info.esHoja
          ? [
              info.pendiente && dato('Faltan', e.dias === null ? 'Sin estimar' : formatoDias(e.dias)),
              (!info.pendiente || estimacion !== e.dias) && estimacion !== null && dato('Estimación', `${formatoDias(estimacion)} al principio`),
            ]
          : [
              e.dias !== null && dato('Objetivo', formatoDias(e.dias)),
              dato(
                'Suma',
                textoSuma(info.suma),
                info.suma.hechos > 0 && ` · ${formatoDias(info.suma.hechos)} hechos`,
                info.suma.despriorizados > 0 && ` · ${formatoDias(info.suma.despriorizados)} despriorizados`,
              ),
              duracion && dato('Duración', `${duracion.replace('dura ', '')}: ${formatoDias(info.duracion.enFila)} en fila + ${formatoDias(info.duracion.enParalelo)} en paralelo`),
              solapes.length > 0 && dato('Aviso', solapes.map((solape) => textoDeSolape(solape, estado.nombresDePersonas, indice)).join(' ')),
              e.desgloseIncompleto && dato('Desglose', 'Incompleto: faltan hojas por identificar'),
            ],
        info.pendiente && e.paralelizable && dato('Paralelizable', info.enParalelo ? 'Sí: cuenta en paralelo' : 'Sí, pero ahora cuenta en fila: espera a algo pendiente'),
        info.personas.propias.length + info.personas.deAbajo.length > 0 && dato('Personas', textoDePersonas(info.personas, estado.nombresDePersonas)),
        e.dependeDe.length > 0 && dato('Depende de', nombres(e.dependeDe)),
        dependientes.length > 0 && dato('Bloquea a', nombres(dependientes)),
        camino && dato('Para terminarlo', `Todo lo necesario: ${textoDeTodo(camino.todo)}.`, h('br'), `Cadena más larga: ${textoDeCadena(camino.cadena)}: ${camino.cadena.pasos.map((paso) => nombreDe(indice.porId.get(paso))).join(' → ')}.`),
        e.nota.trim() && dato('Descripción', notaConFormato(e.nota)),
      ),
      h(
        'div',
        { class: 'ficha-botones' },
        h('button', { type: 'button', class: 'primario', onclick: () => acciones.irAGestion(id) }, 'Editar en Gestión'),
        h('button', { type: 'button', title: 'Copia un resumen en texto de este entregable y de sus hijos directos, para compartirlo por chat o por correo', onclick: () => acciones.copiarResumen(id) }, 'Copiar resumen'),
      ),
    );
  }

  return { pintar };
}
