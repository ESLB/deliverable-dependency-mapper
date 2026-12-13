// Vista Gantt: lo pendiente puesto en el tiempo, de solo lectura. Cuándo
// empieza y termina cada cosa lo decide `programar` (lib/gantt.js); qué filas
// hay y qué dice cada barra, lib/filas-gantt.js; dónde cae cada día,
// lib/escala.js. Aquí solo se dibuja. Nada se edita ni se arrastra: un clic
// selecciona y lo seleccionado se edita en el panel de detalle, el mismo de
// Gestión, que app.js pone al lado.
//
// Rinde con cientos de filas y años de programa: el fondo (fines de semana,
// feriados, días libres, líneas, hoy y los cortes de repaso) es un solo SVG
// para toda la cuadrícula, y cada fila tiene solo sus barras.

import { calendarioDe } from '/lib/calendario.js';
import { ESCALAS, ETIQUETA_DE_ESCALA, cabeceraDe, diasCubiertosDe, finesDeSemanaDe, lineasDe, rangoDelGantt, reglaDe } from '/lib/escala.js';
import { formatoDia } from '/lib/fechas.js';
import { ETIQUETA_DE_DESCUADRE, aproximadoDe, filasPorEntregable, globoDeBarra, gruposPorPersona, textoDeDiaCubierto, textoDeHora } from '/lib/filas-gantt.js';
import { hayFiltro } from '/lib/filtros.js';
import { programar } from '/lib/gantt.js';
import { ordenarPersonas } from '/lib/personas.js';
import { raicesConBarraEncima } from '/lib/separadores.js';
import { formatoDias } from '/lib/sumas.js';
import { h, pintarEn, s } from './dom.js';
import { atajoDePlegado, estaResaltado, nombreDe, numeroDePrioridad, rutaDe, senalDelFoco, textoDelFoco } from './piezas.js';

export const MODOS_DEL_GANTT = ['entregable', 'persona'];
export const ESCALAS_DEL_GANTT = Object.keys(ESCALAS);
const ETIQUETA_DE_MODO = { entregable: 'Por entregable', persona: 'Por persona' };

// Medidas que deben coincidir con estilos.css (`.gantt-fila` y `.gantt-nombre`).
const ALTO_DE_FILA = 36;
const ANCHO_DE_NOMBRES = 300;
/** Lo más estrecho que se dibuja una barra: algo de medio día en la escala Meses no se vería. */
const ANCHO_MINIMO = 4;
/** Cuánto se puede alejar el puntero de una línea (hoy, un corte) para que el globo diga su fecha. */
const HOLGURA_DE_LINEA = 4;
/** Ancho aproximado de un carácter de las etiquetas, para decidir si caben. */
const ANCHO_DE_LETRA = 6.6;

const diaLargo = (momento, anioActual) => formatoDia(momento, anioActual);
const minutosDe = (momento) => Number(momento.slice(11, 13)) * 60 + Number(momento.slice(14, 16));

/**
 * Piezas sueltas del Gantt, con las mismas clases que las barras: para la
 * leyenda de la barra de la vista y la de la Ayuda.
 */
export function piezaDeLeyenda(tipo) {
  const muestra = (clase) => h('span', { class: ['gantt-muestra', clase] });
  if (tipo === 'definida') return muestra('gantt-barra definida');
  if (tipo === 'estimada') return muestra('gantt-barra estimada');
  if (tipo === 'sin-definir') return h('span', { class: 'gantt-incognita gantt-muestra-incognita' }, '?');
  if (tipo === 'rama') return h('span', { class: 'gantt-muestra-rama' }, h('span', { class: 'gantt-rama' }), h('span', { class: 'gantt-rama estimada' }));
  if (tipo === 'descuadre') return muestra('gantt-exceso');
  if (tipo === 'rombo') return h('span', { class: 'gantt-rombo gantt-muestra-rombo' });
  if (tipo === 'hoy') return h('span', { class: 'gantt-muestra-hoy' });
  return null;
}

export function crearGantt(seccion, { acciones }) {
  const herramientas = h('div', { class: 'gantt-herramientas' });
  const marco = h('div', { class: 'gantt-marco' });
  const globo = h('div', { class: 'gantt-globo', role: 'tooltip', hidden: true });
  seccion.append(herramientas, h('div', { class: 'gantt-cuerpo' }, marco), globo);

  /** Lo del último pintado que necesitan los manejadores: contexto, programa, regla y filas. */
  let ultimo = null;
  /** El programa y de qué se calculó: solo se rehace si cambian los datos o el minuto. */
  let calculado = { doc: null, derivados: null, ahora: null, programa: null };
  /** La selección y la escala del último pintado, para saber cuándo hay que mover la vista. */
  let seleccionVista = null;
  let escalaVista = null;

  // --- Globo ---------------------------------------------------------------

  /** Qué enseña el globo: una clave para no rehacerlo en cada movimiento del ratón. */
  let claveDelGlobo = null;
  /** Dónde se enseñó por última vez, para dejarlo en su sitio tras un repintado. */
  let puntoDelGlobo = null;

  function ocultarGlobo() {
    globo.hidden = true;
    claveDelGlobo = null;
  }

  /** Lo coloca junto a un punto de la pantalla, sin salirse de la ventana. */
  function colocarGlobo({ x, y }) {
    const { innerWidth: ancho, innerHeight: alto } = window;
    const caja = globo.getBoundingClientRect();
    const izquierda = Math.min(x + 14, ancho - caja.width - 8);
    const arriba = y + 18 + caja.height > alto - 8 ? y - caja.height - 10 : y + 18;
    globo.style.setProperty('left', `${Math.max(8, izquierda)}px`);
    globo.style.setProperty('top', `${Math.max(8, arriba)}px`);
  }

  function mostrarGlobo(clave, contenido, punto, { rehacer = false } = {}) {
    puntoDelGlobo = punto;
    if (clave !== claveDelGlobo || rehacer) {
      claveDelGlobo = clave;
      pintarEn(
        globo,
        contenido.titulo && h('strong', { class: 'gantt-globo-titulo' }, contenido.titulo),
        contenido.lineas.map((linea) => h('p', { class: linea.alerta && 'alerta' }, linea.texto)),
      );
      globo.hidden = false;
    }
    colocarGlobo(punto);
  }

  const soloTexto = (texto) => ({ titulo: null, lineas: [{ texto }] });

  /** El globo de la barra de una fila. */
  function globoDeFila(clave) {
    const { estado } = ultimo.contexto;
    const fila = ultimo.porClave.get(clave);
    return globoDeBarra({
      id: fila.id,
      barra: ultimo.programa.porId.get(fila.id),
      derivados: estado.derivados,
      cruces: ultimo.programa.crucesPorHoja.get(fila.id),
      calendario: ultimo.calendario,
      nombreDePersona: (id) => estado.nombresDePersonas.get(id) ?? id,
      anioActual: ultimo.anioActual,
    });
  }

  /**
   * Lo que dice el globo en un punto: una pieza con su texto o su barra, una
   * línea (hoy, un corte de repaso) o, en el fondo, un feriado o un día libre
   * de la persona de esa fila. Devuelve [clave, contenido] o null.
   */
  function globoEn(objetivo, clienteX) {
    if (!ultimo?.regla || !(objetivo instanceof Element)) return null;
    const pieza = objetivo.closest('[data-globo]');
    if (pieza?.dataset.globo === 'fila') {
      const clave = pieza.closest('.gantt-fila').dataset.id;
      return [`fila:${clave}`, globoDeFila(clave)];
    }
    // Una marca de la cabecera (hoy, un corte) o una barra dicen lo suyo.
    if (pieza && !pieza.matches('.gantt-cab-arriba, .gantt-cab-abajo')) return [`texto:${pieza.dataset.globo}`, soloTexto(pieza.dataset.globo)];
    const enElTiempo = objetivo.closest('.gantt-pista, .gantt-escala');
    if (!enElTiempo) return null;
    const x = clienteX - marco.querySelector('.gantt-escala').getBoundingClientRect().left;
    const linea = ultimo.lineas.find((l) => Math.abs(l.x - x) <= HOLGURA_DE_LINEA);
    if (linea) return [`texto:${linea.texto}`, soloTexto(linea.texto)];
    // En el fondo y en la cabecera, un feriado o un día libre de la persona de esa fila; si no, en la cabecera, el día o la semana.
    const dia = ultimo.regla.diaEn(x);
    const fila = ultimo.porClave.get(objetivo.closest('.gantt-fila')?.dataset.id) ?? ultimo.grupos.get(objetivo.closest('.gantt-fila')?.dataset.id);
    const cubierto = dia && ultimo.cubiertos.find((c) => c.dia === dia && (c.persona === null || (fila && c.persona === fila.persona)));
    if (cubierto) return [`texto:${cubierto.texto}`, soloTexto(cubierto.texto)];
    return pieza ? [`texto:${pieza.dataset.globo}`, soloTexto(pieza.dataset.globo)] : null;
  }

  /**
   * Tras un repintado, el globo abierto se pone al día o, si su fila ya no
   * está, se esconde. No se esconde sin más: un toque abre el globo y además
   * selecciona la fila, y ese repintado no debe cerrarlo.
   */
  function refrescarGlobo() {
    if (claveDelGlobo === null) return;
    const clave = claveDelGlobo.startsWith('fila:') ? claveDelGlobo.slice(5) : null;
    if (clave === null) return;
    if (ultimo?.porClave?.has(clave)) mostrarGlobo(claveDelGlobo, globoDeFila(clave), puntoDelGlobo, { rehacer: true });
    else ocultarGlobo();
  }

  function globoDesde(evento) {
    const encontrado = globoEn(evento.target, evento.clientX);
    if (encontrado) mostrarGlobo(...encontrado, { x: evento.clientX, y: evento.clientY });
    else ocultarGlobo();
  }

  // Con el ratón, al pasar; con el dedo o el lápiz, al tocar (y se queda hasta el siguiente toque).
  marco.addEventListener('pointermove', (evento) => {
    if (evento.pointerType === 'mouse') globoDesde(evento);
  });
  marco.addEventListener('pointerdown', (evento) => {
    if (evento.pointerType !== 'mouse') globoDesde(evento);
  });
  marco.addEventListener('pointerleave', (evento) => {
    if (evento.pointerType === 'mouse') ocultarGlobo();
  });
  // Con el teclado: el foco va a los nombres, y el globo sale junto a la barra
  // de esa fila. Un clic en un nombre también le da el foco, pero ahí el globo
  // lo da el puntero al pasar: solo cuenta el foco que se ve (`:focus-visible`).
  /** Enseña el globo de la fila de un nombre con el foco; devuelve si lo hizo. */
  function globoDelNombre(nombre) {
    const fila = nombre?.closest?.('.gantt-fila');
    if (!fila || !marco.contains(fila) || !ultimo?.porClave?.has(fila.dataset.id) || !nombre.matches('.gantt-nombre:focus-visible')) return false;
    const barra = fila.querySelector('.principal') ?? nombre;
    const cajaDelMarco = marco.getBoundingClientRect();
    const caja = barra.getBoundingClientRect();
    // Si la barra queda fuera de la vista, el globo va junto al nombre.
    const aLaVista = caja.left < cajaDelMarco.right && caja.right > cajaDelMarco.left + ANCHO_DE_NOMBRES;
    const ancla = aLaVista ? caja : nombre.getBoundingClientRect();
    mostrarGlobo(`fila:${fila.dataset.id}`, globoDeFila(fila.dataset.id), { x: aLaVista ? Math.max(caja.left, cajaDelMarco.left + ANCHO_DE_NOMBRES) : ancla.right - 14, y: ancla.bottom - 10 });
    return true;
  }
  marco.addEventListener('focusin', (evento) => globoDelNombre(evento.target));
  // Al desplazar, el globo del puntero se esconde (ya no está sobre lo que
  // explica); el del foco se recoloca, porque pasar con ↓ a una fila que no se
  // veía también desplaza.
  marco.addEventListener('scroll', () => {
    if (!globoDelNombre(document.activeElement)) ocultarGlobo();
  }, { passive: true });
  marco.addEventListener('focusout', (evento) => {
    // Un repintado no quita el foco al nombre: solo se esconde si el foco se va de verdad.
    if (!marco.contains(evento.relatedTarget)) ocultarGlobo();
  });

  // Un clic en el fondo, debajo de las filas, quita la selección.
  marco.addEventListener('click', (evento) => {
    if (!evento.target.closest('.gantt-fila, .gantt-cabecera')) acciones.seleccionar(null);
  });

  // --- Barra de la vista ---------------------------------------------------

  function segmento(etiqueta, opciones, actual, alElegir) {
    return h(
      'div',
      { class: 'segmento', role: 'group', 'aria-label': etiqueta },
      Object.entries(opciones).map(([valor, texto]) => h('button', { type: 'button', 'aria-pressed': String(valor === actual), onclick: () => alElegir(valor) }, texto)),
    );
  }

  function pintarHerramientas(estado, rango) {
    const { ui } = estado;
    const pieza = (tipo, texto) => h('span', { class: 'leyenda-pieza' }, piezaDeLeyenda(tipo), texto);
    const anioActual = Number(estado.ahora.slice(0, 4));
    pintarEn(
      herramientas,
      segmento('Agrupar', ETIQUETA_DE_MODO, ui.modoGantt, (modoGantt) => acciones.ajustarGantt({ modoGantt })),
      segmento('Escala', ETIQUETA_DE_ESCALA, ui.escalaGantt, (escalaGantt) => acciones.ajustarGantt({ escalaGantt })),
      h(
        'div',
        { class: 'leyenda', 'aria-label': 'Leyenda' },
        pieza('definida', 'definido'),
        pieza('estimada', 'estimado por tamaño'),
        pieza('sin-definir', 'sin definir'),
        pieza('descuadre', ui.modoGantt === 'persona' ? 'descuadre o cruce' : 'descuadre'),
        pieza('hoy', 'hoy'),
      ),
      rango?.recortado &&
        h('span', { class: 'gantt-recorte' }, `Se dibuja hasta el ${diaLargo(`${rango.hasta}T09:00`, anioActual)}; el programa sigue hasta el ${diaLargo(`${rango.ultimoDia}T09:00`, anioActual)}.`),
    );
  }

  // --- Dibujo --------------------------------------------------------------

  /** El programa del documento a la vista, entero: los filtros solo esconden filas. */
  function programaDe(estado) {
    const { docALaVista: doc, derivados, ahora } = estado;
    if (calculado.doc !== doc || calculado.derivados !== derivados || calculado.ahora !== ahora) {
      calculado = { doc, derivados, ahora, programa: programar(doc, derivados, ahora) };
    }
    return calculado.programa;
  }

  /** Una pieza colocada en la pista: `desde` y `hasta` en píxeles, recortados al rango. */
  function tramo(clase, desde, hasta, regla, atributos = {}) {
    const izquierda = Math.max(0, desde);
    const derecha = Math.min(regla.ancho, Math.max(hasta, desde + ANCHO_MINIMO));
    if (derecha <= 0 || izquierda >= regla.ancho) return null;
    return h('span', { class: clase, style: { left: `${izquierda}px`, width: `${Math.max(ANCHO_MINIMO, derecha - izquierda)}px` }, ...atributos });
  }

  /**
   * Lo que va en la pista de una fila: su barra (con lo que no cuadra en rojo),
   * su fecha tentativa y una etiqueta corta. `persona`: en «Por persona», la del
   * grupo, cuyos cruces se marcan.
   */
  function pista(id, persona, { estado, programa, regla, anioActual }) {
    const barra = programa.porId.get(id);
    const e = estado.derivados.indice.porId.get(id);
    const x = regla.x;
    const xi = x(barra.inicio);
    const xf = x(barra.fin);
    const principal = { dataset: { globo: 'fila' } };
    const piezas = [];
    let derecha = xf;

    if (xi >= regla.ancho) {
      // Empieza después de lo que se dibuja: una marca en el borde dice cuándo.
      piezas.push(h('span', { class: 'gantt-sigue principal', dataset: { globo: 'fila' } }, `→ ${diaLargo(barra.inicio, anioActual)}`));
      return piezas;
    }
    if (barra.tipo === 'sin-definir') {
      piezas.push(h('span', { class: 'gantt-incognita principal', style: { left: `${Math.max(0, xi)}px` }, ...principal }, '?'));
      derecha = xi + 18;
    } else if (barra.tipo === 'rama') {
      piezas.push(tramo('gantt-rama principal', xi, x(barra.finDeHijos), regla, principal));
      if (barra.estimadoDesde) piezas.push(tramo('gantt-rama estimada', x(barra.estimadoDesde), xf, regla, principal));
    } else {
      piezas.push(tramo(['gantt-barra', barra.tipo, 'principal'], xi, xf, regla, principal));
    }

    for (const descuadre of barra.descuadres) {
      if (descuadre.tipo === 'pasa-su-fecha') piezas.push(tramo('gantt-exceso', x(descuadre.fecha), x(descuadre.fin), regla, principal));
      else if (descuadre.tipo === 'no-cabe') piezas.push(tramo('gantt-exceso', x(descuadre.finEsperado), x(descuadre.finDeHijos), regla, principal));
      else {
        // Empieza tarde: una bandera en su inicio y una línea hasta donde de verdad empieza.
        const xInicio = x(`${descuadre.inicio}T09:00`);
        piezas.push(tramo('gantt-espera', xInicio, xi, regla, principal));
        if (xInicio >= 0) piezas.push(h('span', { class: 'gantt-bandera', style: { left: `${xInicio}px` }, ...principal }));
      }
    }
    if (persona) {
      for (const cruce of programa.crucesPorHoja.get(id) ?? []) {
        if (cruce.persona === persona) piezas.push(tramo('gantt-exceso cruce', x(cruce.desde), x(cruce.hasta), regla, principal));
      }
    }

    if (e.fechaTentativa) {
      const xFecha = x(e.fechaTentativa);
      if (xFecha >= 0 && xFecha <= regla.ancho) {
        const texto = `Fecha tentativa de «${nombreDe(e)}»: ${diaLargo(e.fechaTentativa, anioActual)} ${textoDeHora(minutosDe(e.fechaTentativa))}`;
        piezas.push(h('span', { class: 'gantt-rombo', style: { left: `${xFecha}px` }, dataset: { globo: texto } }));
        if (xFecha > xi) derecha = Math.max(derecha, xFecha + 7);
      }
    }

    // La etiqueta: cuánto mide y, si algo no cuadra, qué. Va detrás de todo lo
    // de la fila; si no cabe a la derecha, delante de la barra.
    let texto = '';
    if (barra.tipo === 'definida') texto = formatoDias(barra.dias);
    else if (barra.tipo === 'estimada') texto = aproximadoDe(e.tamano);
    else if (barra.tipo === 'sin-definir') texto = 'sin definir';
    const avisos = [...new Set(barra.descuadres.map((d) => ETIQUETA_DE_DESCUADRE[d.tipo]))];
    if (persona && (programa.crucesPorHoja.get(id) ?? []).some((c) => c.persona === persona)) avisos.push('se cruza');
    for (const descuadre of barra.descuadres) {
      if (descuadre.tipo === 'no-cabe') derecha = Math.max(derecha, x(descuadre.finDeHijos));
    }
    const largo = (texto.length + (avisos.length ? avisos.join(' · ').length + 4 : 0)) * ANCHO_DE_LETRA;
    if (largo > 0) {
      const detras = derecha + 6 + largo <= regla.ancho;
      const delante = !detras && xi - 6 - largo >= 0;
      if (detras || delante) {
        piezas.push(
          h(
            'span',
            { class: ['gantt-etiqueta', delante && 'delante'], style: { left: `${detras ? derecha + 6 : xi - 6}px` } },
            texto && h('span', texto),
            avisos.length > 0 && h('span', { class: 'gantt-aviso' }, `⚠ ${avisos.join(' · ')}`),
          ),
        );
      }
    }
    return piezas;
  }

  /** La celda del nombre: sangría, triángulo para plegar, nombre y una línea de debajo. */
  function celdaDeNombre(fila, { estado, filtroActivo }) {
    const e = estado.derivados.indice.porId.get(fila.id);
    const info = estado.derivados.porId.get(fila.id);
    let debajo;
    if (fila.persona !== undefined) {
      // En «Por persona», de dónde cuelga y con quién la comparte.
      const ruta = rutaDe(estado.derivados.indice, fila.id).join(' › ');
      const otras = e.asignados.filter((p) => p !== fila.persona).map((p) => estado.nombresDePersonas.get(p) ?? p);
      debajo = [ruta, otras.length > 0 && `con ${otras.join(', ')}`].filter(Boolean).join(' · ');
    } else {
      debajo = info.personas.propias.map((p) => estado.nombresDePersonas.get(p) ?? p).join(', ');
    }
    const alternador =
      fila.persona === undefined &&
      (fila.plegable
        ? h(
            'button',
            {
              type: 'button',
              class: 'alternar',
              tabindex: '-1',
              'aria-expanded': String(!fila.plegado),
              'aria-label': fila.plegado ? 'Expandir' : 'Contraer',
              disabled: filtroActivo,
              onclick: (evento) => {
                evento.stopPropagation();
                acciones.alternar('colapsadosGestion', fila.id);
              },
            },
            fila.plegado ? '▸' : '▾',
          )
        : h('span', { class: 'alternar' }));
    return h(
      'div',
      {
        class: 'gantt-nombre',
        tabindex: '0',
        role: 'button',
        'aria-label': nombreDe(e),
        style: { '--nivel': String(fila.nivel ?? 0) },
        // Para devolverle el foco tras un repintado, o dárselo al nombre de una raíz al plegar todo.
        dataset: { foco: `gantt:${fila.clave}` },
        onkeydown: (evento) => teclaEnNombre(evento, fila),
      },
      alternador,
      // El número de prioridad va dentro de la línea del nombre, justo antes de él, como en Gestión.
      h('div', { class: 'gantt-textos' }, h('span', { class: 'gantt-titulo' }, numeroDePrioridad(estado, fila.id), nombreDe(e)), debajo && h('span', { class: 'gantt-debajo' }, debajo)),
      senalDelFoco(fila.id, estado),
    );
  }

  /**
   * Intro o Espacio selecciona; ↑ y ↓ pasan a la fila de arriba o de abajo; ←
   * y → pliegan y despliegan la rama (el triángulo no está en el orden de Tab,
   * para que Tab vaya de nombre en nombre). En «Por entregable», como en
   * Gestión, Ctrl+Espacio pliega o despliega la rama y Ctrl+Mayús+Espacio, todo.
   */
  function teclaEnNombre(evento, fila) {
    if (evento.target !== evento.currentTarget) return;
    const atajo = fila.persona === undefined ? atajoDePlegado(evento) : null;
    if (atajo) {
      evento.preventDefault();
      if (hayFiltro(ultimo.contexto.estado.ui)) return;
      if (atajo === 'todo') acciones.alternarTodo({ desde: fila.id, focoDeNombre: (raiz) => `gantt:${raiz}` });
      else if (fila.plegable) acciones.alternar('colapsadosGestion', fila.id);
      return;
    }
    if (evento.altKey || evento.ctrlKey || evento.metaKey) return;
    if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      acciones.seleccionar(fila.id);
      return;
    }
    if (evento.key === 'ArrowLeft' || evento.key === 'ArrowRight') {
      const plegar = evento.key === 'ArrowLeft';
      if (!fila.plegable || fila.plegado === plegar || hayFiltro(ultimo.contexto.estado.ui)) return;
      evento.preventDefault();
      acciones.alternar('colapsadosGestion', fila.id);
      return;
    }
    if (evento.key !== 'ArrowDown' && evento.key !== 'ArrowUp') return;
    const nombres = [...marco.querySelectorAll('.gantt-nombre')];
    const otro = nombres[nombres.indexOf(evento.currentTarget) + (evento.key === 'ArrowDown' ? 1 : -1)];
    if (!otro) return;
    evento.preventDefault();
    otro.focus();
  }

  function cabecera(regla, { ahora, anioActual, cortes, lineas, modo }) {
    const { arriba, abajo } = cabeceraDe(regla);
    const xHoy = regla.x(ahora);
    // Las marcas de la tercera fila no se pisan: la de hoy va a la derecha de su
    // línea y cada corte, a la izquierda de la suya (o a la derecha, si no
    // cabe); la que no cabe se queda sin rótulo, y la línea sigue diciendo su fecha al pasar.
    const ocupado = [];
    const libre = (a, b) => a >= 0 && b <= regla.ancho && ocupado.every(([c, d]) => b <= c || a >= d);
    const marcas = [];
    const textoDeHoy = `hoy · ${diaLargo(ahora, anioActual)}`;
    if (xHoy >= 0 && xHoy <= regla.ancho) {
      const largo = textoDeHoy.length * ANCHO_DE_LETRA + 12;
      const izquierda = xHoy + largo + 4 <= regla.ancho ? xHoy + 4 : xHoy - 4 - largo;
      ocupado.push([izquierda, izquierda + largo]);
      marcas.push(h('span', { class: 'gantt-marca-hoy', style: { left: `${izquierda}px` }, dataset: { globo: `Hoy: ${diaLargo(ahora, anioActual)}, ${textoDeHora(minutosDe(ahora))}` } }, textoDeHoy));
    }
    for (const corte of [...cortes].reverse()) {
      const texto = `repaso ${formatoDia(corte.fecha, anioActual).replace(/^\S+ /, '')}`;
      const largo = texto.length * ANCHO_DE_LETRA + 6;
      const lugar = [corte.x - 4 - largo, corte.x + 4].find((a) => libre(a, a + largo));
      if (lugar === undefined) continue;
      ocupado.push([lugar, lugar + largo]);
      marcas.push(h('span', { class: 'gantt-marca-corte', style: { left: `${lugar}px` }, dataset: { globo: corte.texto } }, texto));
    }
    // Un tramo demasiado estrecho para su rótulo (el primer mes, si empieza a final de mes) se queda sin él; al pasar, sigue diciéndolo.
    const cabe = (p) => p.texto.length * ANCHO_DE_LETRA + 6 <= p.ancho;
    const pieza = (p, clase) => h('span', { class: [clase, p.finDeSemana && 'fin-de-semana'], style: { left: `${p.x}px`, width: `${p.ancho}px` }, dataset: { globo: p.titulo } }, cabe(p) && h('span', p.texto));
    return h(
      'div',
      { class: 'gantt-cabecera' },
      h('div', { class: 'gantt-esquina' }, modo === 'persona' ? 'Persona y sus tareas' : 'Entregable'),
      h(
        'div',
        { class: ['gantt-escala', `escala-${regla.escala}`], style: { width: `${regla.ancho}px` }, dataset: { desde: regla.desde, pxPorDia: String(regla.pxPorDia) } },
        arriba.map((p) => pieza(p, 'gantt-cab-arriba')),
        abajo.map((p) => pieza(p, 'gantt-cab-abajo')),
        lineas.map((l) => h('span', { class: ['gantt-cab-linea', l.clase], style: { left: `${l.x}px` } })),
        marcas,
      ),
    );
  }

  /**
   * El fondo de toda la cuadrícula en una capa: fines de semana, feriados, los
   * días libres de cada persona en las filas de su grupo, las líneas de mes y
   * semana, los cortes de repaso y hoy.
   */
  function fondo(regla, alto, { cubiertos, gruposEnY, lineas }) {
    const { fondo: conFondo } = ESCALAS[regla.escala];
    const rect = (clase, x, ancho, y = 0, altura = alto) => s('rect', { class: clase, x: String(x), y: String(y), width: String(ancho), height: String(altura) });
    return s(
      'svg',
      { class: 'gantt-fondo', width: String(regla.ancho), height: String(alto), 'aria-hidden': 'true' },
      conFondo && finesDeSemanaDe(regla).map((f) => rect('finde', f.x, f.ancho)),
      conFondo &&
        cubiertos.map((c) => {
          if (c.persona === null) return rect('feriado', c.x, c.ancho);
          const grupo = gruposEnY.get(c.persona);
          return grupo && rect('libre', c.x, c.ancho, grupo.y, grupo.alto);
        }),
      lineasDe(regla).map((l) => s('line', { class: l.fuerte ? 'mes' : 'semana', x1: String(l.x), x2: String(l.x), y1: '0', y2: String(alto) })),
      lineas.map((l) => s('line', { class: l.clase, x1: String(l.x), x2: String(l.x), y1: '0', y2: String(alto) })),
    );
  }

  function pintar(contexto) {
    const { estado } = contexto;
    const { ui } = estado;
    const { indice } = estado.derivados;
    const anioActual = Number(estado.ahora.slice(0, 4));
    const programa = programaDe(estado);
    const filtroActivo = hayFiltro(ui);
    const modo = ui.modoGantt;

    // Las filas: las de Gestión, o un grupo por persona.
    const filas = [];
    if (modo === 'persona') {
      const grupos = gruposPorPersona(estado.derivados, programa, { personas: ordenarPersonas(estado.doc.personas), coincidencias: estado.filtrado.coincidencias, persona: ui.persona });
      for (const grupo of grupos) {
        filas.push({ clave: `grupo:${grupo.persona ?? ''}`, grupo });
        for (const id of grupo.hojas) filas.push({ clave: `${grupo.persona ?? ''}:${id}`, id, persona: grupo.persona });
      }
    } else {
      const conBarra = raicesConBarraEncima(estado.doc.entregables, estado.filtrado.visibles);
      for (const fila of filasPorEntregable(estado.derivados, programa, { visibles: estado.filtrado.visibles, colapsados: ui.colapsadosGestion, filtroActivo, conBarra })) {
        filas.push({ clave: fila.id, ...fila });
      }
    }

    if (filas.length === 0) {
      const enfocado = textoDelFoco(estado);
      let mensaje = 'Nada pendiente coincide con el filtro o la búsqueda.';
      if (indice.porId.size === 0) mensaje = 'Todavía no hay entregables. Créalos en Gestión.';
      else if (programa.porId.size === 0) mensaje = 'No hay nada pendiente: todo está hecho o despriorizado.';
      else if (enfocado) mensaje = filtroActivo ? `Nada pendiente de ${enfocado} coincide con el filtro o la búsqueda.` : `En ${enfocado} no queda nada pendiente: todo está hecho o despriorizado.`;
      pintarHerramientas(estado, null);
      pintarEn(marco, h('p', { class: 'vacio' }, mensaje));
      ultimo = { contexto, regla: null };
      ocultarGlobo();
      return;
    }

    const fechas = [...programa.porId.keys()].map((id) => indice.porId.get(id).fechaTentativa).filter(Boolean);
    const repasos = estado.docALaVista.repasos ?? [];
    const rango = rangoDelGantt({ ahora: estado.ahora, fin: programa.fin, fechas, repasos, escala: ui.escalaGantt });
    const regla = reglaDe(rango, ui.escalaGantt);
    pintarHerramientas(estado, rango);

    // Al cambiar de escala, el día que se veía a la izquierda sigue a la izquierda.
    const diaALaIzquierda = escalaVista && escalaVista !== ui.escalaGantt && ultimo?.regla ? ultimo.regla.diaEn(marco.scrollLeft) : null;

    // Lo que dice su fecha al pasar por encima: hoy, los cortes de repaso, los feriados y los días libres.
    const cortes = repasos
      .filter((r) => r.fecha.slice(0, 10) >= rango.desde && r.fecha.slice(0, 10) <= rango.hasta)
      .map((r) => ({ fecha: r.fecha, x: regla.x(r.fecha), texto: `Corte de repaso: ${diaLargo(r.fecha, anioActual)} ${textoDeHora(minutosDe(r.fecha))}` }));
    const lineas = [
      ...cortes.map((c) => ({ x: c.x, clase: 'corte', texto: c.texto })),
      { x: regla.x(estado.ahora), clase: 'hoy', texto: `Hoy: ${diaLargo(estado.ahora, anioActual)}, ${textoDeHora(minutosDe(estado.ahora))}` },
    ].filter((l) => l.x >= 0 && l.x <= regla.ancho);
    const cubiertos = ESCALAS[ui.escalaGantt].fondo
      ? [
          ...diasCubiertosDe(estado.docALaVista.feriados, regla).map((c) => ({ ...c, persona: null, texto: textoDeDiaCubierto('Feriado', c.dia, c.parte, anioActual) })),
          ...(modo === 'persona'
            ? estado.doc.personas.flatMap((p) => diasCubiertosDe(p.libres, regla).map((c) => ({ ...c, persona: p.id, texto: textoDeDiaCubierto(`Día libre de ${p.nombre}`, c.dia, c.parte, anioActual) })))
            : []),
        ]
      : [];
    const gruposEnY = new Map();
    filas.forEach((fila, i) => {
      if (fila.grupo) gruposEnY.set(fila.grupo.persona, { y: i * ALTO_DE_FILA, alto: (fila.grupo.hojas.length + 1) * ALTO_DE_FILA });
    });

    const datos = { estado, programa, regla, anioActual };
    const ancho = ANCHO_DE_NOMBRES + regla.ancho;
    const porClave = new Map(filas.filter((f) => f.id).map((f) => [f.clave, f]));
    // La cabecera de un grupo también sombrea los días libres de su persona.
    const grupos = new Map(filas.filter((f) => f.grupo).map((f) => [f.clave, { persona: f.grupo.persona }]));
    const elementos = filas.map((fila) => {
      if (fila.grupo) {
        const { grupo } = fila;
        const tareas = grupo.hojas.length === 1 ? '1 tarea' : `${grupo.hojas.length} tareas`;
        return h(
          'div',
          { class: 'gantt-fila grupo', style: { width: `${ancho}px` }, dataset: { id: fila.clave } },
          h(
            'div',
            { class: 'gantt-nombre' },
            h(
              'div',
              { class: 'gantt-textos' },
              h('span', { class: 'gantt-titulo' }, grupo.nombre),
              h('span', { class: 'gantt-debajo' }, tareas, grupo.cruces > 0 && h('span', { class: 'gantt-aviso' }, ` · ${grupo.cruces === 1 ? '1 cruce' : `${grupo.cruces} cruces`}`)),
            ),
          ),
          h('div', { class: 'gantt-pista', style: { width: `${regla.ancho}px` } }),
        );
      }
      const info = estado.derivados.porId.get(fila.id);
      return h(
        'div',
        {
          class: [
            'gantt-fila',
            info.esHoja ? 'hoja' : 'rama',
            fila.persona === undefined && info.profundidad === 0 && 'raiz',
            fila.separador && 'separador',
            !estado.filtrado.coincidencias.has(fila.id) && 'contexto',
            estado.seleccion === fila.id && 'seleccionada',
            // Con el foco puesto, lo marcado en el activo: como en Gestión, franja y negrita en el nombre, y su barra con borde.
            estaResaltado(estado, fila.id) && 'enfocada',
          ],
          style: { width: `${ancho}px` },
          dataset: { id: fila.clave, entregable: fila.id },
          onclick: () => acciones.seleccionar(fila.id),
        },
        celdaDeNombre(fila, { estado, filtroActivo }),
        h('div', { class: 'gantt-pista', style: { width: `${regla.ancho}px` } }, pista(fila.id, fila.persona, datos)),
      );
    });

    const alto = filas.length * ALTO_DE_FILA;
    pintarEn(
      marco,
      h(
        'div',
        { class: 'gantt-lienzo', style: { width: `${ancho}px` } },
        cabecera(regla, { ahora: estado.ahora, anioActual, cortes, lineas, modo }),
        h('div', { class: 'gantt-filas', style: { height: `${alto}px` } }, fondo(regla, alto, { cubiertos, gruposEnY, lineas }), elementos),
      ),
    );

    ultimo = { contexto, programa, regla, porClave, grupos, lineas, cubiertos, anioActual, calendario: calendarioDe(estado.docALaVista) };
    refrescarGlobo();

    if (diaALaIzquierda) marco.scrollLeft = regla.xDelDia(diaALaIzquierda);
    escalaVista = ui.escalaGantt;
    if (estado.seleccion !== seleccionVista) seleccionadaALaVista(estado.seleccion, regla);
    seleccionVista = estado.seleccion;
  }

  /** Mueve la cuadrícula lo justo para que se vea la fila seleccionada y el principio de su barra. */
  function seleccionadaALaVista(id, regla) {
    const fila = id && marco.querySelector(`.gantt-fila[data-entregable="${CSS.escape(id)}"]`);
    if (!fila) return;
    const altoDeCabecera = marco.querySelector('.gantt-cabecera').offsetHeight;
    const arriba = fila.offsetTop + altoDeCabecera;
    if (arriba - altoDeCabecera < marco.scrollTop) marco.scrollTop = arriba - altoDeCabecera;
    else if (arriba + ALTO_DE_FILA > marco.scrollTop + marco.clientHeight) marco.scrollTop = arriba + ALTO_DE_FILA - marco.clientHeight;
    const barra = fila.querySelector('.principal');
    if (!barra) return;
    const x = barra.offsetLeft;
    const visible = marco.clientWidth - ANCHO_DE_NOMBRES;
    if (x < marco.scrollLeft || x > marco.scrollLeft + visible - 40) marco.scrollLeft = Math.max(0, Math.min(x - 40, regla.ancho - visible));
  }

  return { pintar, ocultarGlobo };
}
