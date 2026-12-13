// El buscador del detalle: un campo de texto con su lista de resultados, con el
// que se elige un entregable en «Depende de» y en «Padre» (ver `pintarDetalle`
// en vista-gestion.js). Sustituye a un desplegable con el árbol entero, en el
// que con cientos de entregables no se encontraba nada. Qué se ofrece primero
// y qué coincide con lo escrito lo decide lib/buscador.js; aquí, cómo se pinta
// y se maneja.
//
// Sigue el patrón «combobox» de ARIA: el foco se queda siempre en el campo y la
// opción resaltada se anuncia con `aria-activedescendant`.
//
// La página se repinta entera con cada cambio (ver dom.js). Lo escrito, si la
// lista está abierta y qué va resaltado se guardan aquí, fuera del DOM, y cada
// pintado lo vuelve a dibujar igual: un repintado no cierra la lista ni le
// quita nada a quien escribe. Solo hay uno activo: el que tiene el foco.
//
// La lista va fija sobre la página (`position: fixed`), con el ancho del campo:
// dentro del detalle la recortaría su propia barra, y con el detalle debajo
// apenas tendría alto. Si no cabe debajo del campo, se abre hacia arriba.

import { buscarEntre, ordenarPorCercania, prepararBusqueda } from '/lib/buscador.js';
import { h, pintarEn } from './dom.js';
import { nombreDe, rutaDe } from './piezas.js';

/** Cuántos resultados se pintan como mucho: para llegar a otros se afina la búsqueda. */
const TOPE = 50;
/** Alto máximo de la lista, en px: unas nueve opciones de dos líneas a la vista. */
const ALTO_MAXIMO = 340;
/** Lo que se deja libre entre la lista y el borde de la ventana. */
const MARGEN = 8;

/**
 * El buscador activo: `clave` (la de su campo, `data-foco`), si la lista está
 * `abierta`, lo `escrito` en él (null si no se ha escrito nada: el campo
 * enseña su valor), la opción `resaltada` (-1 ninguna), si la lista va
 * `haciaArriba` y dónde se colocó (`estilo`). null si no hay ninguno.
 */
let activo = null;

/** Los candidatos del activo, ordenados y listos para buscar. Se calculan al abrirlo, no en cada tecla. */
let preparados = null;

/** Lo último que se pintó de cada buscador, por su clave: para manejarlo entre pintados. */
const pintados = new Map();

const campoDe = (clave) => document.querySelector(`input[data-foco="${CSS.escape(clave)}"]`);
const idDeLista = (clave) => `lista-${clave}`;

/**
 * El buscador. `opciones`:
 * - `clave`: la de su campo (`data-foco`), única en la página.
 * - `etiqueta`: su nombre para un lector de pantalla; `marcador`: el texto del campo vacío.
 * - `valor`: lo que enseña el campo mientras no se escribe en él; `titulo`, su `title`.
 * - `derivados`: los de la página; `cerca`: el entregable del detalle, del que se mide la cercanía.
 * - `candidatos()`: los ids que se pueden elegir. Se llama al abrir la lista, no al pintarla cerrada.
 * - `fija`: `{texto, valor}` de una opción que va siempre arriba, o nada.
 * - `deshabilitado`; `vaciarAlElegir`: el campo queda vacío y con el foco, para elegir otro.
 * - `alElegir(valor)`: el id elegido, o el `valor` de la opción fija.
 */
export function buscadorDeEntregable(opciones) {
  pintados.set(opciones.clave, opciones);
  return h('div', { class: 'buscador' }, contenido(opciones));
}

/** Lo que se escribe para comparar en cada tecla, calculado una vez por documento. */
function preparadosDe(opciones) {
  if (preparados?.clave !== opciones.clave || preparados.derivados !== opciones.derivados) {
    const ids = ordenarPorCercania(opciones.derivados, opciones.cerca, opciones.candidatos());
    preparados = { clave: opciones.clave, derivados: opciones.derivados, lista: prepararBusqueda(opciones.derivados.indice, ids) };
  }
  return preparados.lista;
}

/** Las opciones de la lista: la fija y, debajo, lo que coincide, hasta el tope. */
function resultados(opciones) {
  const ids = buscarEntre(preparadosDe(opciones), activo.escrito ?? '');
  const fija = opciones.fija ? [{ valor: opciones.fija.valor, fija: true }] : [];
  return { lista: [...fija, ...ids.slice(0, TOPE).map((id) => ({ valor: id }))], hayMas: ids.length > TOPE, ninguno: ids.length === 0 };
}

const estaAbierto = (opciones) => activo?.clave === opciones.clave && activo.abierta && !opciones.deshabilitado;

function contenido(opciones) {
  const { clave } = opciones;
  const abierto = estaAbierto(opciones);
  const encontrados = abierto ? resultados(opciones) : null;
  const resaltada = abierto ? activo.resaltada : -1;
  const escrito = activo?.clave === clave ? activo.escrito : null;
  return [
    h('input', {
      class: 'selector buscador-campo',
      type: 'text',
      role: 'combobox',
      autocomplete: 'off',
      spellcheck: 'false',
      value: escrito ?? opciones.valor,
      placeholder: opciones.marcador,
      title: opciones.titulo,
      disabled: Boolean(opciones.deshabilitado),
      'aria-label': opciones.etiqueta,
      'aria-autocomplete': 'list',
      'aria-expanded': String(abierto),
      'aria-controls': abierto ? idDeLista(clave) : null,
      'aria-activedescendant': resaltada >= 0 ? `${idDeLista(clave)}-${resaltada}` : null,
      dataset: { foco: clave },
      onfocus: (evento) => alEnfocar(opciones, evento.target),
      onmousedown: (evento) => alPulsar(opciones, evento),
      oninput: (evento) => alEscribir(opciones, evento.target.value),
      onkeydown: (evento) => alPulsarTecla(opciones, evento),
      onblur: () => setTimeout(comprobarFoco),
    }),
    abierto &&
      h(
        'div',
        { class: 'buscador-desplegable', style: activo.estilo },
        encontrados.lista.length > 0 &&
          h(
            'ul',
            { class: 'buscador-lista', id: idDeLista(clave), role: 'listbox', 'aria-label': opciones.etiqueta },
            encontrados.lista.map((item, i) => opcion(opciones, item, i, i === resaltada)),
          ),
        encontrados.ninguno && h('p', { class: 'buscador-nota' }, 'Nada coincide'),
        encontrados.hayMas && h('p', { class: 'buscador-nota' }, 'Sigue escribiendo para afinar'),
      ),
  ];
}

/** Una opción: el nombre y, debajo, pequeño, de dónde cuelga. Lo hecho y lo despriorizado se pueden elegir, pero se nota. */
function opcion(opciones, item, i, resaltada) {
  const comun = {
    id: `${idDeLista(opciones.clave)}-${i}`,
    role: 'option',
    'aria-selected': String(resaltada),
    // El foco se queda en el campo: si no, el clic lo sacaría de él y la lista se cerraría antes de elegir.
    onmousedown: (evento) => evento.preventDefault(),
    onclick: () => elegir(opciones, item.valor),
  };
  if (item.fija) return h('li', { ...comun, class: ['buscador-opcion', 'fija', resaltada && 'resaltada'] }, h('span', { class: 'buscador-nombre' }, opciones.fija.texto));
  const { indice, porId } = opciones.derivados;
  const info = porId.get(item.valor);
  const nombre = nombreDe(indice.porId.get(item.valor));
  const ruta = rutaDe(indice, item.valor).join(' › ');
  const situacion = info.despriorizado ? 'despriorizado' : info.hecho ? 'hecho' : null;
  return h(
    'li',
    {
      ...comun,
      class: ['buscador-opcion', resaltada && 'resaltada', situacion && 'apagada'],
      title: `${ruta ? `${ruta} › ` : ''}${nombre}${situacion ? ` (${situacion})` : ''}`,
    },
    h('span', { class: 'buscador-linea' }, h('span', { class: 'buscador-nombre' }, nombre), situacion && h('span', { class: 'buscador-situacion' }, situacion === 'hecho' ? '✓ hecho' : 'despriorizado')),
    ruta && h('span', { class: 'buscador-ruta' }, ruta),
  );
}

/** Vuelve a pintar solo este buscador, sin esperar al repintado de la página. */
function refrescar(opciones) {
  const campo = campoDe(opciones.clave);
  if (!campo) return;
  pintarEn(campo.parentElement, contenido(opciones));
  colocar();
}

function abrir(opciones, { escrito = null } = {}) {
  const sigue = activo?.clave === opciones.clave ? activo : null;
  // Al pasar de un buscador a otro (de «Depende de» a «Padre» con Tab), el de antes se cierra ya, sin esperar a su `blur`.
  const anterior = activo && !sigue ? pintados.get(activo.clave) : null;
  activo = { clave: opciones.clave, abierta: true, escrito, resaltada: -1, haciaArriba: sigue?.haciaArriba ?? null, estilo: sigue?.estilo ?? null };
  if (anterior) refrescar(anterior);
}

function alEnfocar(opciones, campo) {
  // El foco que vuelve (de otra ventana, o tras un repintado) no reabre lo que se cerró con Esc.
  if (activo?.clave === opciones.clave) return;
  abrir(opciones);
  // En «Padre» el campo enseña el actual: se selecciona para escribir encima.
  if (campo.value) campo.select();
  refrescar(opciones);
}

/** Con el ratón: al entrar, todo el texto seleccionado (el clic no lo deshace); ya dentro y con la lista cerrada, la abre. */
function alPulsar(opciones, evento) {
  const campo = evento.currentTarget;
  if (evento.button !== 0) return;
  if (document.activeElement !== campo) {
    evento.preventDefault();
    campo.focus();
    return;
  }
  if (activo?.clave === opciones.clave && !activo.abierta) {
    abrir(opciones, { escrito: activo.escrito });
    refrescar(opciones);
  }
}

function alEscribir(opciones, texto) {
  abrir(opciones, { escrito: texto });
  // Al escribir, la primera coincidencia queda resaltada: Intro la elige.
  if (texto.trim() !== '') activo.resaltada = resultados(opciones).lista.findIndex((item) => !item.fija);
  refrescar(opciones);
}

function alPulsarTecla(opciones, evento) {
  if (evento.isComposing || evento.altKey || evento.ctrlKey || evento.metaKey) return;
  const campo = evento.currentTarget;
  const abierto = estaAbierto(opciones);
  switch (evento.key) {
    case 'ArrowDown':
    case 'ArrowUp': {
      evento.preventDefault();
      if (!abierto) {
        // Abre la lista con la primera opción resaltada, lista para Intro.
        abrir(opciones, { escrito: activo?.clave === opciones.clave ? activo.escrito : null });
        activo.resaltada = resultados(opciones).lista.length > 0 ? 0 : -1;
      } else {
        const cuantas = resultados(opciones).lista.length;
        const paso = evento.key === 'ArrowDown' ? 1 : -1;
        activo.resaltada = cuantas === 0 ? -1 : Math.min(cuantas - 1, Math.max(0, activo.resaltada + paso));
      }
      refrescar(opciones);
      mostrarResaltada(opciones);
      return;
    }
    case 'Enter': {
      evento.preventDefault();
      if (!abierto || activo.resaltada < 0) return;
      const item = resultados(opciones).lista[activo.resaltada];
      if (item) elegir(opciones, item.valor);
      return;
    }
    case 'Escape': {
      evento.preventDefault();
      // El primero cierra la lista; el segundo sale del campo sin cambiar nada.
      if (abierto) {
        activo.abierta = false;
        refrescar(opciones);
        return;
      }
      campo.value = opciones.valor;
      campo.blur();
      return;
    }
    default:
  }
}

/** Deja la opción resaltada a la vista dentro de la lista, sin desplazar nada más. */
function mostrarResaltada(opciones) {
  const lista = document.getElementById(idDeLista(opciones.clave));
  const elegida = activo && document.getElementById(`${idDeLista(opciones.clave)}-${activo.resaltada}`);
  if (!lista || !elegida) return;
  if (elegida.offsetTop < lista.scrollTop) lista.scrollTop = elegida.offsetTop;
  else if (elegida.offsetTop + elegida.offsetHeight > lista.scrollTop + lista.clientHeight) lista.scrollTop = elegida.offsetTop + elegida.offsetHeight - lista.clientHeight;
}

function elegir(opciones, valor) {
  const campo = campoDe(opciones.clave);
  activo = { ...activo, clave: opciones.clave, abierta: false, escrito: null, resaltada: -1 };
  // Hasta que la página se repinte con el cambio, el campo dice ya lo elegido (ver `despuesDePintar`).
  if (campo) campo.value = opciones.vaciarAlElegir || valor === null ? '' : nombreDe(opciones.derivados.indice.porId.get(valor));
  refrescar(opciones);
  opciones.alElegir(valor);
}

/**
 * Si el activo perdió el foco de verdad (con Tab, un clic fuera, un segundo
 * Esc), se cierra y el campo vuelve a enseñar su valor. Se mira después del
 * `blur`: un repintado que mueve el campo le quita el foco un momento y se lo
 * devuelve en seguida (ver `pintarTodo` en app.js).
 */
function comprobarFoco() {
  if (!activo) return;
  const campo = campoDe(activo.clave);
  if (campo && campo === document.activeElement) return;
  activo = null;
  const opciones = campo && pintados.get(campo.dataset.foco);
  if (!opciones) return;
  campo.value = opciones.valor;
  refrescar(opciones);
}

/**
 * Después de cada pintado del detalle. El campo con el foco no recibe su valor
 * nuevo al repintar (ver dom.js), así que, mientras no se escribe en él, se le
 * pone aquí: en «Padre», el padre nuevo tras elegir, o el de antes si no se
 * pudo cambiar o se deshizo. Y la lista abierta se vuelve a colocar, por si el
 * campo se movió.
 */
export function despuesDePintar() {
  const campo = document.activeElement;
  const opciones = campo instanceof HTMLInputElement && pintados.get(campo.dataset.foco);
  if (opciones) {
    const escribiendo = activo?.clave === opciones.clave && activo.escrito !== null;
    if (!escribiendo && campo.value !== opciones.valor) campo.value = opciones.valor;
  }
  colocar();
  // Si el campo activo ya no tiene el foco (el detalle se escondió, o pasó a otro entregable), se cierra.
  if (activo) setTimeout(comprobarFoco);
}

/**
 * Si en este campo Ctrl+Z puede deshacer el último cambio de la página en vez
 * de lo escrito: es un buscador y no se ha escrito nada en él. Así, tras
 * agregar una dependencia o cambiar de padre, Ctrl+Z lo deshace sin salir del campo.
 */
export function esBuscadorSinEscribir(elemento) {
  const clave = elemento?.dataset?.foco;
  if (!pintados.has(clave) || elemento.getAttribute('role') !== 'combobox') return false;
  return activo?.clave !== clave || activo.escrito === null;
}

/**
 * Coloca la lista abierta pegada a su campo y con su ancho, debajo o, si no
 * cabe y arriba hay más sitio, encima. El lado se decide al abrirla, al
 * desplazar y al cambiar el tamaño de la ventana, no al escribir: la lista no
 * salta de un lado a otro mientras se filtra.
 */
function colocar({ decidir = false } = {}) {
  if (!activo?.abierta) return;
  const campo = campoDe(activo.clave);
  const desplegable = campo?.parentElement.querySelector('.buscador-desplegable');
  if (!desplegable) return;
  const caja = campo.getBoundingClientRect();
  const altoDeVentana = document.documentElement.clientHeight;
  const debajo = altoDeVentana - caja.bottom - MARGEN;
  const encima = caja.top - MARGEN;
  if (decidir || activo.haciaArriba === null) {
    const lista = desplegable.querySelector('.buscador-lista');
    const notas = [...desplegable.querySelectorAll('.buscador-nota')].reduce((suma, nota) => suma + nota.offsetHeight, 0);
    const necesita = Math.min(ALTO_MAXIMO, (lista?.scrollHeight ?? 0) + notas + 2);
    activo.haciaArriba = debajo < necesita && encima > debajo;
  }
  // Si el campo quedó fuera de lo que se ve del detalle (al desplazarlo), la lista no flota suelta.
  const panel = campo.closest('.detalle')?.getBoundingClientRect();
  const fuera = panel && (caja.bottom <= panel.top || caja.top >= panel.bottom);
  const estilo = {
    left: `${caja.left}px`,
    width: `${caja.width}px`,
    'max-height': `${Math.max(0, Math.min(ALTO_MAXIMO, activo.haciaArriba ? encima : debajo))}px`,
    ...(activo.haciaArriba ? { bottom: `${altoDeVentana - caja.top + 2}px` } : { top: `${caja.bottom + 2}px` }),
    ...(fuera && { visibility: 'hidden' }),
  };
  activo.estilo = estilo;
  desplegable.style.cssText = '';
  for (const [propiedad, valor] of Object.entries(estilo)) desplegable.style.setProperty(propiedad, valor);
}

// Al desplazar el detalle o la página, o al cambiar el tamaño de la ventana, la
// lista sigue a su campo. El desplazamiento de la propia lista no cuenta.
document.addEventListener('scroll', (evento) => {
  if (activo?.abierta && !(evento.target instanceof Element && evento.target.closest('.buscador-desplegable'))) colocar({ decidir: true });
}, true);
window.addEventListener('resize', () => colocar({ decidir: true }));
