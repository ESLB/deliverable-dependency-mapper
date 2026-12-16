// Estado de la página, carga y guardado, y la barra superior. Las vistas
// reciben el estado y un conjunto de acciones; ninguna toca los datos por su cuenta.

import { actualizar, agregarDependencia, ancestros, cambiarPadre, crear, crearDetrasDe, descendientes, duplicar, eliminar, indexar, meterUnNivel, mover, nuevoId, quitarDependencia, sacarUnNivel } from '/lib/arbol.js';
import { agregarFeriado, calendarioDe, quitarFeriado } from '/lib/calendario.js';
import { FILTROS, alcanceDelFoco, dependenciasDelFoco, filtrar, hayFiltro, marcados } from '/lib/filtros.js';
import { momentoLocal } from '/lib/fechas.js';
import { agregarFoco, conLista, desmarcar, eliminarFoco, marcar, moverEnElOrden, ordenDelFoco, quitarMarcas, renombrarFoco } from '/lib/focos.js';
import { anotarCambio, cerrarGrupo, deshacer, historialVacio, primeroQueReaparece, rehacer } from '/lib/historial.js';
import { exportarMarkdown } from '/lib/markdown.js';
import { agregarDiaLibre, agregarPersona, asignar, desasignar, eliminarPersona, ordenarPersonas, quitarDiaLibre, renombrarPersona, solapesDePersonas } from '/lib/personas.js';
import { plazosDe } from '/lib/plazo.js';
import { prioridadesDelFoco, prioridadesEnMarkdown } from '/lib/prioridades.js';
import { documentoSinPrivados, esRaizPrivada, idsPrivados } from '/lib/privado.js';
import { anotarDias, anotarRepaso, darPorRevisado, hojasPorRepasar } from '/lib/repaso.js';
import { CRITICIDAD_RAIZ_NUEVA } from '/lib/reglas.js';
import { resumenes } from '/lib/resumen.js';
import { derivar, formatoDias, pendientesQueCuelgan } from '/lib/sumas.js';
import { agregarTag, cambiarTag, eliminarTag, ponerTag } from '/lib/tags.js';
import { esBuscadorSinEscribir } from './buscador.js';
import { h, pintarEn } from './dom.js';
import { atajoDeFoco, focoActivo, motivoParaNoReorganizar, nombreDe, nombreDelFoco, plegadoDeTodo } from './piezas.js';
import { pintarDetalle, pintarTabla } from './vista-gestion.js';
import { ESCALAS_DEL_GANTT, MODOS_DEL_GANTT, crearGantt } from './vista-gantt.js';
import { crearMapa } from './vista-mapa.js';
import { pintarNota } from './vista-nota.js';
import { limpiarErrorDePersonas, pintarPersonas } from './vista-personas.js';
import { pintarRepaso } from './vista-repaso.js';
import { pintarTags, reiniciarDialogoDeTags } from './vista-tags.js';
import { pintarAyuda } from './vista-ayuda.js';
import { pintarCalendario, reiniciarDialogoDeCalendario } from './vista-calendario.js';
import { limpiarErrorDeFocos, pintarFocos } from './vista-focos.js';
import { pintarPrioridades } from './vista-prioridades.js';

const CLAVE_UI = 'entregables.ui.v1';
const VISTAS = ['gestion', 'mapa', 'gantt'];
const ESPERA_DE_GUARDADO = 400;
const ESPERA_DE_REINTENTO = 3000;

const $ = (id) => document.getElementById(id);

const estado = {
  /** El documento tal como se guarda. null mientras no se pudo cargar. Los cambios se hacen siempre sobre él. */
  doc: null,
  /**
   * El documento como se muestra: `doc`, o `doc` sin lo privado mientras está
   * puesto «Ocultar privadas» (ver `documentoSinPrivados`). Todo lo que se ve o
   * sale de la página (vistas, resumen, repaso, exportación) se lee de aquí.
   */
  docALaVista: null,
  /** Ids de lo que hay en `doc` y no en `docALaVista`. */
  ocultos: new Set(),
  /** Los datos derivados de `docALaVista`. */
  derivados: null,
  /** id → nombre de las personas del documento. */
  nombresDePersonas: new Map(),
  /** id → tag ({id, nombre, color}) de los tags del documento. */
  tags: new Map(),
  /** id → su número en el orden de prioridad del foco activo, de lo marcado en él a la vista (ver `ordenDelFoco`). */
  numerosDelFoco: new Map(),
  filtrado: null,
  seleccion: null,
  /** Id del entregable cuya nota está abierta en su diálogo, o null. */
  notaAbierta: null,
  /** El momento del último pintado (ver `momentoLocal`): con él se calculan los plazos y hace cuánto se revisó cada hoja. */
  ahora: momentoLocal(new Date()),
  /** id → plazo de lo pendiente con fecha tentativa, a `ahora` (ver `plazosDe`). */
  plazos: new Map(),
  /** id de rama → personas repetidas en trabajos que la duración da por superpuestos (ver `solapesDePersonas`). */
  solapes: new Map(),
  /** El repaso abierto en su diálogo, o null: {ids, verHistorial}. `ids`: las hojas que entraron al abrirlo, en su orden. */
  repaso: null,
  /** Si existe, no se puede editar ni guardar: {tipo, mensaje, detalle?, ruta?}. */
  bloqueo: null,
  /** Ruta del archivo de datos en el disco, como la da el servidor. La enseña la Ayuda. */
  rutaDeDatos: null,
  ui: cargarUi(),
};

/**
 * Los documentos de antes, para deshacer y rehacer (ver lib/historial.js).
 * Solo entran los cambios de datos: filtros, plegado y selección no. Vive en
 * memoria y se vacía al recargar los datos o al bloquearse la página.
 */
let historial = historialVacio();

/**
 * El entregable que se acaba de crear, mientras se le sigue editando: desde que
 * se crea hasta que el foco sale de su fila y de su detalle, o se pulsa fuera
 * de ellos con el ratón o el dedo (ver `sigueEnSuEdicion`). Si sale sin nombre y sin que se le haya tocado nada más,
 * se elimina solo: un «+ hijo» de más no deja basura. Solo vive en la página.
 *
 * `{id, grupo, creado, docAntes, historialAntes, seleccionAntes}`. `grupo`: el
 * del historial; crearlo, escribir su nombre y moverlo con el teclado son un
 * solo paso de deshacer. `creado`: el entregable tal como nació, para saber si
 * se le tocó algo. El resto, cómo estaba todo antes de crearlo.
 */
let recienCreado = null;

// ---------------------------------------------------------------------------
// Preferencias de la interfaz (no son datos: viven en el navegador)
// ---------------------------------------------------------------------------

function cargarUi() {
  // `busqueda` y `persona` no se guardan: al recargar se empieza sin buscar y viendo a todas las personas.
  // `detalleAbierto`: si en el detalle está abierto el plegable con la criticidad, la urgencia, los días y las fechas.
  // `detalleEscondido`: si el panel de detalle está escondido tras su pestaña, en todas las vistas.
  // `modoGantt` y `escalaGantt`: cómo agrupa el Gantt sus filas y cuánto tiempo cabe en la pantalla.
  // `focoActivo`: el id del foco al que va lo que se marca y que se pone con el botón del foco;
  // si no existe (en un documento nuevo, o tras eliminarlo o deshacer), `recalcular` pone el primero.
  // `focoPuesto`: si se ve solo lo marcado en él y lo que lo bloquea (ver `filtrar`). Las marcas son datos, van en el
  // archivo; esto se recuerda aquí, a diferencia de la persona: es cómo se está trabajando.
  // Si ya no queda nada marcado lo quita `recalcular`. Un `foco` guardado por una versión
  // anterior (las raíces elegidas) se ignora.
  const ui = { vista: 'gestion', filtro: 'todos', busqueda: '', persona: '', focoActivo: null, focoPuesto: false, soloPendientes: false, ocultarPrivadas: false, detalleAbierto: false, detalleEscondido: false, colapsadosGestion: new Set(), colapsadosMapa: new Set(), modoGantt: 'entregable', escalaGantt: 'semanas' };
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_UI)) ?? {};
    if (VISTAS.includes(guardada.vista)) ui.vista = guardada.vista;
    if (FILTROS.includes(guardada.filtro)) ui.filtro = guardada.filtro;
    if (typeof guardada.focoActivo === 'string') ui.focoActivo = guardada.focoActivo;
    ui.focoPuesto = guardada.focoPuesto === true;
    ui.soloPendientes = guardada.soloPendientes === true;
    // Se recuerda: recargar la página mientras se comparte la pantalla no debe enseñar lo privado.
    ui.ocultarPrivadas = guardada.ocultarPrivadas === true;
    ui.detalleAbierto = guardada.detalleAbierto === true;
    ui.detalleEscondido = guardada.detalleEscondido === true;
    ui.colapsadosGestion = new Set(guardada.colapsadosGestion ?? []);
    ui.colapsadosMapa = new Set(guardada.colapsadosMapa ?? []);
    if (MODOS_DEL_GANTT.includes(guardada.modoGantt)) ui.modoGantt = guardada.modoGantt;
    if (ESCALAS_DEL_GANTT.includes(guardada.escalaGantt)) ui.escalaGantt = guardada.escalaGantt;
  } catch {
    // Preferencias ilegibles: se empieza con las de fábrica.
  }
  const enDireccion = location.hash.slice(1);
  if (VISTAS.includes(enDireccion)) ui.vista = enDireccion;
  return ui;
}

function guardarUi() {
  const { busqueda, persona, ...ui } = estado.ui;
  try {
    localStorage.setItem(
      CLAVE_UI,
      JSON.stringify({ ...ui, colapsadosGestion: [...ui.colapsadosGestion], colapsadosMapa: [...ui.colapsadosMapa] }),
    );
  } catch {
    // Sin almacenamiento local la página funciona igual.
  }
}

// ---------------------------------------------------------------------------
// Carga y guardado
// ---------------------------------------------------------------------------

let sucio = false;
let guardando = false;
let temporizador = null;

const TEXTO_DE_GUARDADO = {
  guardado: 'Guardado',
  pendiente: 'Cambios sin guardar…',
  guardando: 'Guardando…',
  error: 'Reintentando guardar…',
  detenido: 'Guardado detenido',
};

function mostrarGuardado(situacion) {
  const marca = $('estado-guardado');
  marca.textContent = TEXTO_DE_GUARDADO[situacion];
  marca.title = situacion === 'error' ? 'No se pudo guardar. Se vuelve a intentar cada pocos segundos.' : '';
  marca.dataset.situacion = situacion;
}

/**
 * Rehace todo lo que sale del documento tras un cambio de los datos o de lo que se oculta.
 * `siQuedaFuera`: qué hacer si lo seleccionado queda fuera del foco (ver `revisarFoco`).
 * @returns {string|null} el aviso de lo que cambió solo en el foco, para mostrarlo, o null
 */
function recalcular({ siQuedaFuera = 'deseleccionar' } = {}) {
  estado.ocultos = estado.ui.ocultarPrivadas ? idsPrivados(estado.doc.entregables) : new Set();
  estado.docALaVista = documentoSinPrivados(estado.doc, estado.ocultos);
  estado.derivados = derivar(estado.docALaVista.entregables);
  estado.solapes = solapesDePersonas(estado.derivados);
  estado.nombresDePersonas = new Map(estado.doc.personas.map((p) => [p.id, p.nombre]));
  if (!estado.nombresDePersonas.has(estado.ui.persona)) estado.ui.persona = '';
  estado.tags = new Map(estado.doc.tags.map((tag) => [tag.id, tag]));
  if (estado.seleccion && !estado.derivados.porId.has(estado.seleccion)) estado.seleccion = null;
  // El foco activo puede dejar de existir (al eliminarlo, al deshacer su creación): pasa a serlo el primero.
  const otroActivo = !estado.doc.focos.some((f) => f.id === estado.ui.focoActivo);
  if (otroActivo) estado.ui.focoActivo = estado.doc.focos[0].id;
  const avisoDeFoco = revisarFoco(siQuedaFuera);
  if (otroActivo && estado.ui.focoPuesto) desplegarElFoco();
  estado.filtrado = filtrar(estado.derivados, estado.ui);
  if (recienCreado && !estado.derivados.porId.has(recienCreado.id)) recienCreado = null;
  return avisoDeFoco;
}

/** Lo que se dice cuando el foco se quita solo porque el activo no tiene nada marcado a la vista. */
function avisoSinMarcas() {
  const donde = nombreDelFoco(estado);
  return donde === 'foco' ? 'Ya no queda nada marcado: se quitó el foco.' : `En ${donde} no hay nada marcado: se quitó el foco.`;
}
const AVISO_FOCO_QUITADO = 'Se quitó el foco para mostrar el entregable.';

/**
 * Que nadie se quede mirando una pantalla sin lo que toca. Con el foco puesto:
 *
 * - Si ya no queda nada marcado a la vista en el foco activo (se desmarcó lo
 *   último, lo marcado quedó oculto con «Ocultar privadas», o el activo es
 *   otro, elegido en el menú o porque se eliminó el que lo era), el foco se quita solo.
 * - Si lo seleccionado queda fuera de lo que deja ver el foco: con
 *   'deseleccionar' deja de estar seleccionado (es lo que pasa al desmarcar
 *   algo, que desaparece de la vista a propósito); con 'quitar', el foco se
 *   quita (lo que vuelve al deshacer debe verse). Nunca se marca nada solo:
 *   marcar es un dato.
 *
 * @param {'deseleccionar'|'quitar'} siQuedaFuera
 * @returns {string|null} el aviso, si hay algo que explicar
 */
function revisarFoco(siQuedaFuera) {
  if (!estado.ui.focoPuesto) return null;
  const alcance = alcanceDelFoco(estado.derivados, estado.ui.focoActivo);
  if (alcance === null) {
    estado.ui.focoPuesto = false;
    return avisoSinMarcas();
  }
  if (estado.seleccion === null || alcance.has(estado.seleccion)) return null;
  if (siQuedaFuera === 'deseleccionar') {
    estado.seleccion = null;
    return null;
  }
  estado.ui.focoPuesto = false;
  return AVISO_FOCO_QUITADO;
}

/** Identifica el archivo que leímos o escribimos por última vez: el servidor la compara antes de guardar. */
let huella;

async function cargar() {
  let respuesta;
  try {
    respuesta = await (await fetch('/api/datos')).json();
    estado.rutaDeDatos = respuesta.ruta ?? null;
  } catch {
    bloquear({ tipo: 'conexion', mensaje: 'No se pudo leer los datos. ¿Sigue en marcha el servidor local?' });
    pintar();
    return;
  }
  if (!respuesta.ok) {
    estado.doc = null;
    bloquear({ tipo: 'danado', ...respuesta });
    pintar();
    return;
  }
  estado.doc = respuesta.doc;
  huella = respuesta.huella;
  estado.bloqueo = null;
  // Lo de antes de recargar no se puede deshacer: podría pisar lo que cambió en otra pestaña.
  historial = historialVacio();
  recienCreado = null;
  sucio = false;
  recalcular();
  mostrarGuardado('guardado');
  pintar();
}

function bloquear(bloqueo) {
  estado.bloqueo = bloqueo;
  historial = historialVacio();
  recienCreado = null;
  clearTimeout(temporizador);
  mostrarGuardado('detenido');
}

function programarGuardado(espera = ESPERA_DE_GUARDADO) {
  clearTimeout(temporizador);
  temporizador = setTimeout(guardar, espera);
}

function marcarSucio() {
  sucio = true;
  mostrarGuardado('pendiente');
  programarGuardado();
}

async function guardar({ alSalir = false } = {}) {
  clearTimeout(temporizador);
  if (!sucio || guardando || estado.bloqueo) return;
  guardando = true;
  sucio = false;
  mostrarGuardado('guardando');

  const cuerpo = JSON.stringify(estado.doc);
  let respuesta;
  let resultado;
  try {
    respuesta = await fetch('/api/datos', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...(huella && { 'If-Match': huella }) },
      body: cuerpo,
      // Deja terminar la petición aunque la pestaña se cierre (el navegador lo limita a cuerpos pequeños).
      keepalive: alSalir && cuerpo.length < 60_000,
    });
    resultado = await respuesta.json();
  } catch {
    resultado = null;
  }
  guardando = false;

  if (respuesta?.ok && resultado?.ok) {
    estado.doc.revision = resultado.revision;
    huella = resultado.huella;
    if (sucio) programarGuardado();
    else mostrarGuardado('guardado');
    return;
  }
  sucio = true;
  if (resultado?.motivo === 'conflicto' || resultado?.motivo === 'danado' || resultado?.motivo === 'invalido') {
    bloquear({ tipo: resultado.motivo, ...resultado });
    pintar();
    return;
  }
  mostrarGuardado('error');
  programarGuardado(ESPERA_DE_REINTENTO);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') guardar({ alSalir: true });
});

window.addEventListener('beforeunload', (evento) => {
  if ((sucio || guardando) && !estado.bloqueo) {
    guardar({ alSalir: true });
    evento.preventDefault();
  }
});

// ---------------------------------------------------------------------------
// Cambios sobre los datos
// ---------------------------------------------------------------------------

/**
 * El mensaje de un rechazo, listo para mostrarse. Las reglas se comprueban con
 * el documento entero, así que un rechazo puede nombrar algo oculto (un bloqueo
 * circular que pasa por algo privado, por ejemplo): en ese caso se dice sin nombres.
 */
function sinNombrarLoOculto(mensaje) {
  const nombraAlgoOculto = estado.doc.entregables.some((e) => estado.ocultos.has(e.id) && mensaje.includes(`«${e.nombre || e.id}»`));
  return nombraAlgoOculto ? 'No se puede: lo impide algo privado, que ahora está oculto.' : mensaje;
}

/**
 * Aplica un cambio puro al documento, sin avisar ni repintar, y lo anota en el
 * historial para poder deshacerlo.
 *
 * `agrupar`: los cambios seguidos con el mismo valor son un solo paso de
 * deshacer (ver `anotarCambio`). Lo usan los campos que guardan en cada tecla.
 * @returns {string|null} null si se aplicó, o el mensaje de la regla que lo rechazó
 */
function intentar(cambio, { agrupar = null } = {}) {
  if (estado.bloqueo || !estado.doc) return 'Ahora mismo no se puede editar.';
  let nuevo;
  try {
    nuevo = cambio(estado.doc);
  } catch (error) {
    return sinNombrarLoOculto(error.message);
  }
  if (nuevo !== estado.doc) {
    historial = anotarCambio(historial, estado.doc, agrupar);
    // El «Deshacer» de la tostada ya desharía este cambio, no el que anunciaba.
    if (tostadaConDeshacer) ocultarTostada();
    estado.doc = nuevo;
    const avisoDeFoco = recalcular();
    marcarSucio();
    if (avisoDeFoco) avisar(avisoDeFoco);
  }
  return null;
}

/**
 * Aplica un cambio puro al documento. Si la regla lo rechaza, avisa y repinta
 * para que los controles vuelvan a mostrar el valor real.
 */
function mutarDoc(cambio, { silencioso = false, agrupar = null } = {}) {
  if (estado.bloqueo || !estado.doc) return false;
  const rechazo = intentar(cambio, { agrupar });
  if (rechazo) avisar(rechazo);
  if (rechazo || !silencioso) programarPintado();
  return !rechazo;
}

/**
 * Como `mutarDoc`, para los cambios que solo tocan la lista de entregables. El
 * orden de prioridad de los focos se pone al día con la lista nueva (ver
 * `conLista`): lo eliminado sale de él.
 */
function mutar(cambio, opciones) {
  return mutarDoc((doc) => conLista(doc, cambio(doc.entregables)), opciones);
}

/** Despliega las ramas de las que cuelga el entregable en Gestión y, con `enElMapa`, también en el Mapa. */
function expandirHasta(id, { enElMapa = false } = {}) {
  for (const ancestro of ancestros(estado.derivados.indice, id)) {
    estado.ui.colapsadosGestion.delete(ancestro);
    if (enElMapa) estado.ui.colapsadosMapa.delete(ancestro);
  }
}

/**
 * Al poner el foco o cambiar de foco activo con él puesto: despliega lo que
 * lleva a cada marcado en el activo y a lo que trae por dependencia, para que
 * se vea lo que toca.
 */
function desplegarElFoco() {
  const { focoActivo: foco } = estado.ui;
  const traidos = dependenciasDelFoco(estado.derivados, foco).keys();
  for (const id of [...marcados(estado.derivados.indice, foco), ...traidos]) expandirHasta(id, { enElMapa: true });
}

/**
 * Si el foco, los filtros o la búsqueda esconden al entregable, lo deja a la
 * vista. Si lo esconde el foco, se quita (no se marca nada: marcar es un dato).
 * Si con eso no basta, se quitan los filtros, la búsqueda y la persona.
 * @returns {string|null} el aviso de lo que cambió, para mostrarlo, o null si no hizo falta
 */
function asegurarVisible(id) {
  if (estado.filtrado.visibles.has(id)) return null;
  let sinFoco = false;
  if (estado.ui.focoPuesto && !alcanceDelFoco(estado.derivados, estado.ui.focoActivo)?.has(id)) {
    estado.ui.focoPuesto = false;
    sinFoco = true;
    estado.filtrado = filtrar(estado.derivados, estado.ui);
    if (estado.filtrado.visibles.has(id)) return AVISO_FOCO_QUITADO;
  }
  const habia = hayFiltro(estado.ui);
  estado.ui.filtro = 'todos';
  estado.ui.busqueda = '';
  estado.ui.persona = '';
  if (!estado.derivados.porId.get(id).pendiente) estado.ui.soloPendientes = false;
  estado.filtrado = filtrar(estado.derivados, estado.ui);
  const quitado = habia ? 'se quitaron los filtros y la búsqueda' : 'se quitó «Solo pendientes»';
  return sinFoco ? `Se quitó el foco y ${quitado} para mostrar el entregable.` : `${quitado[0].toUpperCase()}${quitado.slice(1)} para mostrar el entregable.`;
}

/**
 * Crea un entregable vacío y deja el foco en su nombre. Con `detrasDe`, nace
 * como hermano de ese, justo detrás; si no, como último hijo de `padre`.
 */
function crearEntregable(padre, { detrasDe = null } = {}) {
  if (estado.bloqueo || !estado.doc || noSeReorganiza()) return;
  const id = nuevoId(estado.doc.entregables);
  const datos = { id, padre, criticidad: padre === null ? CRITICIDAD_RAIZ_NUEVA : null };
  const antes = { docAntes: estado.doc, historialAntes: historial, seleccionAntes: estado.seleccion };
  const grupo = `nombre:${id}`;
  const cambio = detrasDe === null ? (lista) => crear(lista, datos) : (lista) => crearDetrasDe(lista, detrasDe, datos);
  if (!mutar(cambio, { agrupar: grupo })) return;
  recienCreado = { id, grupo, creado: estado.derivados.indice.porId.get(id), ...antes };
  estado.ui.vista = 'gestion';
  estado.seleccion = id;
  expandirHasta(id);
  const aviso = asegurarVisible(id);
  if (aviso) avisar(aviso);
  programarPintado({ foco: `fila:${id}:nombre`, mostrar: id });
}

/** Lo que se dice al pulsar el botón del foco o Ctrl+Mayús+. sin nada marcado en el activo; también es el título del botón. */
function sinMarcas() {
  const donde = nombreDelFoco(estado);
  if (donde === 'foco') return 'Todavía no hay nada marcado. Marca lo que quieras ver con ◎ en su fila, con Ctrl+. en su fila o con «En foco» en su detalle.';
  return `Todavía no hay nada marcado en ${donde}. Marca lo que quieras ver con ◎ en su fila, con Ctrl+. en su fila o con su casilla en el detalle.`;
}

/** Cuándo se dijo por última vez que no se reorganiza: para no repetirlo en ráfaga. */
let ultimoAvisoDeNoReorganizar = 0;

/**
 * La regla de `motivoParaNoReorganizar`, para las acciones: si no se puede,
 * lo dice (una vez cada pocos segundos, aunque se insista con el teclado) y
 * devuelve true. Los botones ya están deshabilitados; esto cubre los atajos
 * y cualquier otro camino (ver `REORGANIZAN`).
 */
function noSeReorganiza() {
  const motivo = motivoParaNoReorganizar(estado);
  if (!motivo) return false;
  const ahora = Date.now();
  const aLaVista = !$('tostada').hidden && $('tostada').textContent === motivo;
  if (!aLaVista || ahora - ultimoAvisoDeNoReorganizar > 3000) avisar(motivo);
  ultimoAvisoDeNoReorganizar = ahora;
  return true;
}

// ---------------------------------------------------------------------------
// El recién creado
// ---------------------------------------------------------------------------

/**
 * Si `destino` (lo que recibe el foco o donde se pulsa con el ratón o el dedo)
 * sigue siendo editar el recién creado:
 * su fila (de su nombre a su criticidad, urgencia y días con Tab), su detalle
 * o un diálogo abierto desde él (al cerrarse, el foco vuelve a su detalle).
 * Con el detalle escondido, la pestaña que lo muestra cuenta como el detalle:
 * pulsarla es ir a editarlo ahí.
 */
function sigueEnSuEdicion(destino) {
  if (!(destino instanceof Element)) return false;
  if (destino.closest('dialog')) return true;
  if (destino.closest('#detalle, #mostrar-detalle')) return estado.seleccion === recienCreado.id;
  return destino.closest('tr.fila')?.dataset.id === recienCreado.id;
}

/**
 * Si el recién creado sigue sin nombre (solo espacios cuenta como sin nombre)
 * y como nació: sin hijos, sin nada que dependa de él y con los mismos campos.
 * Moverlo con el teclado no cuenta como tocarlo.
 */
function sigueSinTocar({ id, creado }) {
  const indice = indexar(estado.doc.entregables);
  const e = indice.porId.get(id);
  if (!e || e.nombre.trim() !== '' || indice.hijos.get(id).length > 0) return false;
  if (estado.doc.entregables.some((otro) => otro.dependeDe.includes(id))) return false;
  // Al cambiar de padre, una raíz pierde las marcas que solo valen en una raíz.
  const LO_QUE_CAMBIA_AL_MOVERLO = ['nombre', 'padre', 'privado', 'separador'];
  return Object.keys(creado).every((campo) => LO_QUE_CAMBIA_AL_MOVERLO.includes(campo) || JSON.stringify(e[campo]) === JSON.stringify(creado[campo]));
}

/**
 * Da por terminada la edición del recién creado. Si quedó sin nombre y sin
 * tocar, lo elimina sin preguntar ni avisar, y la selección vuelve a su padre
 * o, si era raíz, a lo que estaba seleccionado antes de crearlo. No mueve el scroll.
 * `enfocar`: deja el foco en el nombre de lo que queda seleccionado (para Esc e Intro).
 */
function soltarRecienCreado({ enfocar = false } = {}) {
  const recien = recienCreado;
  recienCreado = null;
  if (!recien || estado.bloqueo || !estado.doc || !sigueSinTocar(recien)) return;
  const { padre } = estado.doc.entregables.find((e) => e.id === recien.id);
  if (historial.atras.at(-1) === recien.docAntes) {
    // Desde que nació solo se escribió en su nombre o se movió: se vuelve a como
    // estaba todo antes, también el historial, y crearlo no deja rastro.
    estado.doc = { ...recien.docAntes, revision: estado.doc.revision };
    historial = cerrarGrupo(recien.historialAntes);
    recalcular();
    marcarSucio();
  } else if (intentar((doc) => conLista(doc, eliminar(doc.entregables, recien.id))) !== null) {
    return;
  }
  const quedan = (id) => id !== null && estado.derivados.porId.has(id);
  estado.seleccion = [padre, recien.seleccionAntes].find(quedan) ?? null;
  if (enfocar && estado.seleccion) focoSinDesplazar = `fila:${estado.seleccion}:nombre`;
  // Si se soltó con un clic, la tabla no cambia hasta soltar el botón del ratón:
  // si no, la fila quitada movería lo que se está pulsando y el clic se perdería.
  if (punteroPulsado) retenerPintado();
  programarPintado();
}

/**
 * Intro y Esc en el nombre de un entregable, en su fila o en el detalle.
 * `crearDebajo`: Intro solo (sin Mayús, Alt, Ctrl ni Cmd) crea el hermano
 * siguiente aunque no se esté en racha: es el nombre de una fila del árbol (en
 * el detalle y en la lista «Para empezar», Intro solo confirma y sale). Un
 * Intro de más no deja nada: el nuevo, vacío, se descarta al salir de él.
 */
function teclaEnNombre(id, evento, { crearDebajo = false } = {}) {
  if (evento.isComposing || (evento.key !== 'Enter' && evento.key !== 'Escape')) return;
  const esElRecienCreado = recienCreado?.id === id;
  const sinNombre = evento.target.value.trim() === '';
  if (evento.key === 'Escape') {
    if (!esElRecienCreado || !sinNombre) return;
    evento.preventDefault();
    soltarRecienCreado({ enfocar: true });
    return;
  }
  evento.preventDefault();
  const soloIntro = !(evento.shiftKey || evento.altKey || evento.ctrlKey || evento.metaKey);
  if (!esElRecienCreado && !(crearDebajo && soloIntro)) {
    evento.target.blur();
    return;
  }
  // Sin nombre, Intro termina la racha: lo vacío se descarta como al salir de él.
  if (esElRecienCreado && sinNombre) {
    soltarRecienCreado({ enfocar: true });
    return;
  }
  // Con nombre, queda confirmado y nace el siguiente justo debajo, listo para
  // escribirlo. Salir del campo cierra lo escrito como un paso de deshacer
  // aparte: si el nuevo se descarta, lo escrito se queda.
  const { padre } = estado.derivados.indice.porId.get(id);
  if (esElRecienCreado) recienCreado = null;
  evento.target.blur();
  crearEntregable(padre, { detrasDe: id });
}

/**
 * Los ids que no están en pantalla: lo privado oculto y lo que dejan fuera los
 * filtros, la búsqueda, la persona y «Solo pendientes». Al subir, bajar o meter
 * un nivel se pasan de largo: el hermano anterior o siguiente es el que se ve.
 */
function idsQueNoSeVen() {
  const { visibles } = estado.filtrado;
  return new Set(estado.doc.entregables.map((e) => e.id).filter((id) => !visibles.has(id)));
}

/**
 * Tras cambiar de sitio un entregable: si era privado (por ser una raíz privada
 * o colgar de una) y ya no lo es, lo avisa, sin nombrar nada.
 */
function avisarSiDejoDeSerPrivado(id, eraPrivado) {
  if (!eraPrivado || idsPrivados(estado.doc.entregables).has(id)) return;
  avisar(
    estado.doc.entregables.find((e) => e.id === id).padre === null
      ? 'Ahora es una raíz y ya no es privada. Para ocultarla, márcala «Privada» en su detalle.'
      : 'Ya no es privado: ahora cuelga de una raíz que no es privada.',
  );
}

/**
 * Cambia el sitio de un entregable desde el teclado. El foco sigue en su nombre
 * y la fila queda a la vista, aunque el padre nuevo estuviera plegado.
 */
function moverConTeclado(id, cambio) {
  // Lo que se mueve el recién creado va en el mismo paso de deshacer que su creación.
  const agrupar = recienCreado?.id === id ? recienCreado.grupo : null;
  const eraPrivado = idsPrivados(estado.doc.entregables).has(id);
  if (!mutar(cambio, { agrupar })) return;
  avisarSiDejoDeSerPrivado(id, eraPrivado);
  expandirHasta(id);
  programarPintado({ foco: `fila:${id}:nombre`, mostrar: id });
}

// ---------------------------------------------------------------------------
// Deshacer y rehacer
// ---------------------------------------------------------------------------

/**
 * Pasa al documento de antes (`deshacer`) o al de después (`rehacer`). El
 * resultado se guarda como cualquier otro cambio. Si con eso vuelve un
 * entregable eliminado, queda seleccionado y a la vista.
 */
function volverAOtroDocumento(paso, hecho, nada) {
  if (estado.bloqueo || !estado.doc) return;
  const resultado = paso(historial, estado.doc);
  if (!resultado) {
    avisar(nada);
    return;
  }
  const antes = estado.doc.entregables;
  historial = resultado.historial;
  estado.doc = resultado.doc;
  recienCreado = null;
  const avisoDeFoco = recalcular({ siQuedaFuera: 'quitar' });
  marcarSucio();
  const vuelve = primeroQueReaparece(antes, estado.doc.entregables);
  // Con «Ocultar privadas» puesto, lo que vuelve puede ser privado: entonces no se ve.
  if (vuelve === null || !estado.derivados.porId.has(vuelve)) {
    avisar(avisoDeFoco ? `${hecho}. ${avisoDeFoco}` : hecho);
    programarPintado();
    return;
  }
  estado.seleccion = vuelve;
  expandirHasta(vuelve, { enElMapa: true });
  const quitado = asegurarVisible(vuelve) ?? avisoDeFoco;
  avisar(quitado ? `${hecho}. ${quitado}` : hecho);
  programarPintado({ mostrar: vuelve });
}

const deshacerCambio = () => volverAOtroDocumento(deshacer, 'Deshecho', 'No hay nada que deshacer.');
const rehacerCambio = () => volverAOtroDocumento(rehacer, 'Rehecho', 'No hay nada que rehacer.');

const NO_SON_DE_TEXTO = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image']);

/** Si en el elemento se escribe: ahí Ctrl+Z es del navegador y deshace lo escrito. */
function esCampoDeTexto(elemento) {
  if (!(elemento instanceof Element)) return false;
  if (elemento.isContentEditable || elemento.nodeName === 'TEXTAREA') return true;
  return elemento.nodeName === 'INPUT' && !NO_SON_DE_TEXTO.has(elemento.type);
}

document.addEventListener('keydown', (evento) => {
  if (evento.defaultPrevented || evento.altKey || !(evento.ctrlKey || evento.metaKey)) return;
  const tecla = evento.key.toLowerCase();
  const esDeshacer = tecla === 'z' && !evento.shiftKey;
  // Con Y, solo Ctrl: en Mac, Cmd+Y es el historial del navegador.
  const esRehacer = (tecla === 'z' && evento.shiftKey) || (tecla === 'y' && !evento.shiftKey && evento.ctrlKey && !evento.metaKey);
  if (!esDeshacer && !esRehacer) return;
  // Con un diálogo abierto no cambia la página de detrás. En un buscador del
  // detalle en el que no se ha escrito nada, sí es el de la página: deshace la
  // dependencia o el padre que se acaba de elegir sin salir del campo.
  if ((esCampoDeTexto(evento.target) && !esBuscadorSinEscribir(evento.target)) || document.querySelector('dialog[open]')) return;
  evento.preventDefault();
  if (esDeshacer) deshacerCambio();
  else rehacerCambio();
});

document.addEventListener('focusout', (evento) => {
  // Un repintado que cambia de sitio una fila le quita el foco un momento: no es que el usuario se haya ido.
  if (pintando) return;
  // Tampoco si se fue a otra ventana: al volver, el foco sigue donde estaba.
  if (!document.hasFocus()) return;
  // Con el ratón o el dedo, si el recién creado se suelta ya se decidió al pulsar
  // (ver `pointerdown`): si sigue aquí, se pulsó dentro de su edición, aunque el
  // foco se vaya a ninguna parte. Con el teclado lo decide adónde va el foco.
  const sigueConElRecien = recienCreado !== null && (punteroPulsado || sigueEnSuEdicion(evento.relatedTarget));
  // Lo escrito en un campo es un paso de deshacer hasta que se sale de él. El del
  // recién creado sigue abierto mientras se le edita: crearlo, escribir su nombre
  // y moverlo con el teclado son un solo paso, aunque entre medias se pase con Tab a otro campo.
  const esSuGrupo = sigueConElRecien && historial.grupo === recienCreado.grupo;
  if (esCampoDeTexto(evento.target) && !esSuGrupo) historial = cerrarGrupo(historial);
  if (recienCreado && !sigueConElRecien) soltarRecienCreado();
});

// Tras un clic en una zona sin controles de su edición el foco queda en ninguna
// parte, y desde ahí Tab no provoca `focusout`: se mira adónde llega el foco.
document.addEventListener('focusin', (evento) => {
  if (pintando || punteroPulsado || !recienCreado || evento.relatedTarget !== null) return;
  if (!sigueEnSuEdicion(evento.target)) soltarRecienCreado();
});

// Para no repintar entre que se pulsa y se suelta el botón del ratón (ver `soltarRecienCreado`).
let punteroPulsado = false;
/** Dónde se pulsó por última vez con el ratón o el dedo. */
let destinoDelPuntero = null;
// Con el ratón o el dedo, el recién creado se suelta al pulsar fuera de su edición,
// antes de que el clic llegue a nada: así el clic nunca actúa sobre él ya
// descartado. No vale mirar adónde va el foco: un clic en un texto o en una zona
// sin controles no se lo da a nadie, y en Safari un clic no enfoca botones ni casillas.
window.addEventListener('pointerdown', (evento) => {
  punteroPulsado = true;
  destinoDelPuntero = evento.target;
  if (recienCreado && !sigueEnSuEdicion(evento.target)) soltarRecienCreado();
}, true);
for (const tipo of ['pointerup', 'pointercancel']) {
  window.addEventListener(tipo, () => {
    punteroPulsado = false;
    // Después del clic, que llega justo detrás.
    if (pintadoRetenido) setTimeout(liberarPintado);
  }, true);
}

const acciones = {
  crearHijo: (padre) => crearEntregable(padre),

  /**
   * Ctrl+Intro en una fila (ver vista-gestion.js): lo mismo que su «+ hijo».
   * Antes sale del control, como al pulsar el botón: así se confirma lo que
   * guarda al salir (los días) y, si la fila es el recién creado ya con nombre,
   * queda confirmado. Si es el recién creado aún vacío y sin tocar, no hace
   * nada: el hijo colgaría de algo que se iba a descartar.
   */
  crearHijoConTeclado: (padre, control) => {
    if (recienCreado?.id === padre && sigueSinTocar(recienCreado)) return;
    control.blur();
    crearEntregable(padre);
  },

  /** `silencioso`: guarda sin repintar, para no interrumpir mientras se escribe. */
  actualizar: (id, cambios, opciones) => mutar((lista) => actualizar(lista, id, cambios), opciones),

  /** Los días de un entregable. En una hoja son los que le faltan, y el cambio la deja revisada ahora. */
  cambiarDias: (id, dias) => mutar((lista) => anotarDias(lista, id, dias, momentoLocal(new Date()))),

  /** Lo que le falta a la hoja sigue igual: solo anota que se revisó ahora. */
  darPorRevisado: (id) => mutar((lista) => darPorRevisado(lista, id, momentoLocal(new Date()))),

  /** Entre los hermanos que se ven: pasa de largo a los que no están en pantalla. */
  mover: (id, delta) => mutar((lista) => mover(lista, id, delta, idsQueNoSeVen())),

  // Las dependencias se cambian de una en una y por id: la lista que se ve de un
  // entregable puede no tener las que apuntan a algo oculto, y no hay que perderlas.
  // Con el foco puesto, lo que se agrega puede entrar en él por dependencia: se
  // despliega lo que lleva a ello, como al poner el foco, para que se vea llegar.
  agregarDependencia(id, otro) {
    if (mutar((lista) => agregarDependencia(lista, id, otro)) && estado.ui.focoPuesto) expandirHasta(otro, { enElMapa: true });
  },
  quitarDependencia: (id, otro) => mutar((lista) => quitarDependencia(lista, id, otro)),

  /**
   * Marca o desmarca como hecho. Marcar algo con hijos da por hecho todo lo que
   * cuelga de él, así que antes se confirma, diciendo cuánto pendiente cubre.
   * Desmarcar y marcar una hoja no preguntan. Todo se puede deshacer.
   */
  async marcarHecho(id, hecho) {
    if (!estado.derivados?.porId.has(id)) return;
    const { indice } = estado.derivados;
    if (hecho && indice.hijos.get(id).length > 0) {
      const pendientes = pendientesQueCuelgan(estado.derivados, id);
      const confirmado = await confirmar({
        titulo: `¿Dar por hecho «${nombreDe(indice.porId.get(id))}»?`,
        mensaje: pendientes === 0
          ? 'Ya no le queda nada pendiente debajo.'
          : `También ${pendientes === 1 ? 'queda hecho el entregable pendiente que cuelga' : `quedan hechos los ${pendientes} entregables pendientes que cuelgan`} de él.`,
        aceptar: 'Marcar como hecho',
        peligro: false,
      });
      // Al cancelar, la casilla, que ya se había marcado, vuelve a como estaba.
      // Si mientras se preguntaba dejó de estar, no hay nada que marcar.
      if (!confirmado || !estado.derivados.porId.has(id)) {
        programarPintado();
        return;
      }
    }
    mutar((lista) => actualizar(lista, id, { hecho }));
  },

  /**
   * Mete o saca el entregable de un foco; sin `foco`, del activo (el ◎ de la
   * fila y Ctrl+.). Con el foco puesto, sacarlo del activo lo hace desaparecer
   * de la vista (ver `revisarFoco`); meterlo o sacarlo de otro no cambia lo que se ve.
   */
  marcarEnFoco(id, marcado, foco = estado.ui.focoActivo) {
    if (!estado.derivados?.porId.has(id)) return;
    mutarDoc((doc) => (marcado ? marcar(doc, id, foco) : desmarcar(doc, id, foco)));
  },

  /**
   * Pone o quita el foco: el botón de la barra y Ctrl+Mayús+. Deja ver lo
   * marcado en el foco activo. Al ponerlo se despliega lo que lleva a ello
   * (ver `desplegarElFoco`), y lo seleccionado que queda fuera deja de
   * estarlo: el detalle no debe enseñar algo que no está en pantalla.
   */
  alternarFoco() {
    if (!estado.doc) return;
    if (estado.ui.focoPuesto) {
      cambiarUi({ focoPuesto: false });
      return;
    }
    if (alcanceDelFoco(estado.derivados, estado.ui.focoActivo) === null) {
      avisar(sinMarcas());
      return;
    }
    desplegarElFoco();
    estado.ui.focoPuesto = true;
    revisarFoco('deseleccionar');
    cambiarUi({});
  },

  /**
   * Cambia el foco activo, desde su menú: lo que se marca va a él. Con el foco
   * puesto, la vista pasa a lo suyo al instante, como al ponerlo; si no tiene
   * nada marcado a la vista, el foco se quita con un aviso (ver `revisarFoco`).
   */
  elegirFoco(id) {
    if (!estado.doc || id === estado.ui.focoActivo || !estado.doc.focos.some((f) => f.id === id)) return;
    estado.ui.focoActivo = id;
    const aviso = revisarFoco('deseleccionar');
    if (estado.ui.focoPuesto) desplegarElFoco();
    cambiarUi({});
    if (aviso) avisar(aviso);
  },

  /** Saca de una vez del foco activo todo lo marcado a la vista (lo privado oculto no se toca): un solo paso de deshacer, y el aviso lo ofrece. */
  quitarMarcasDelActivo() {
    if (!estado.doc) return;
    const foco = focoActivo(estado);
    const ids = marcados(estado.derivados.indice, foco.id);
    if (ids.length === 0) return;
    const conFoco = estado.ui.focoPuesto;
    const donde = nombreDelFoco(estado);
    if (!mutarDoc((doc) => quitarMarcas(doc, foco.id, ids))) return;
    const marcas = ids.length === 1 ? 'la marca' : `las ${ids.length} marcas`;
    avisar(`Se ${ids.length === 1 ? 'quitó' : 'quitaron'} ${marcas}${donde === 'foco' ? '' : ` de ${donde}`}${conFoco ? ' y el foco' : ''}.`, { conDeshacer: true });
  },

  // Las tres que siguen las usa el diálogo de focos, que tapa los avisos
  // normales: devuelven null, o el mensaje del rechazo para que lo muestre él.

  /** Agrega un foco, que pasa a ser el activo: lo que se marque a continuación va a él. */
  agregarFoco(nombre) {
    const id = nuevoId(estado.doc?.focos ?? []);
    const rechazo = intentar((doc) => agregarFoco(doc, { id, nombre }));
    if (rechazo) return rechazo;
    acciones.elegirFoco(id);
    return null;
  },

  renombrarFoco: (id, nombre) => intentar((doc) => renombrarFoco(doc, id, nombre)),

  /**
   * Elimina un foco sin preguntar: sus marcas no son trabajo, y el aviso
   * ofrece «Deshacer». Si era el activo, lo pasa a ser el primero que queda
   * (ver `recalcular`), y con el foco puesto se ve lo suyo o, si no tiene
   * nada marcado, el foco se quita.
   */
  eliminarFoco(id) {
    const foco = estado.doc?.focos.find((f) => f.id === id);
    if (!foco) return null;
    const eraElActivo = id === estado.ui.focoActivo;
    const conFoco = estado.ui.focoPuesto;
    const rechazo = intentar((doc) => eliminarFoco(doc, id));
    if (rechazo) return rechazo;
    let aviso = `Se eliminó el foco «${foco.nombre}».`;
    if (eraElActivo) aviso += ` Ahora el activo es «${focoActivo(estado).nombre}»${conFoco && !estado.ui.focoPuesto ? ', que no tiene nada marcado: se quitó el foco' : ''}.`;
    avisar(aviso, { conDeshacer: true });
    programarPintado();
    return null;
  },

  abrirFocos() {
    limpiarErrorDeFocos();
    $('dialogo-focos').showModal();
    programarPintado();
  },

  cerrarFocos: () => $('dialogo-focos').close(),

  /** Abre las prioridades del foco activo: lo marcado en él, en orden, con lo que necesita antes y lo que incluye. */
  abrirPrioridades() {
    $('dialogo-prioridades').showModal();
    programarPintado();
  },

  cerrarPrioridades: () => $('dialogo-prioridades').close(),

  /**
   * Sube (`delta` -1) o baja (+1) un entregable en el orden de prioridad del
   * foco activo. Solo informa (no toca el árbol ni las fechas), así que se
   * puede con el foco puesto; se deshace como cualquier cambio. Lo privado
   * oculto se pasa de largo. El foco del teclado sigue en él.
   */
  moverPrioridad(id, delta) {
    if (!estado.doc) return;
    const foco = focoActivo(estado).id;
    mutarDoc((doc) => moverEnElOrden(doc, foco, id, delta, estado.ocultos), { silencioso: true });
    programarPintado({ foco: `prioridad:${id}` });
  },

  /** Copia al portapapeles, en Markdown, lo mismo que enseña el diálogo de prioridades. */
  async copiarPrioridades() {
    if (!estado.doc) return;
    const foco = focoActivo(estado);
    const copiado = await copiarTexto(prioridadesEnMarkdown(foco.nombre, prioridadesDelFoco(estado.derivados, foco, { nombresDePersonas: estado.nombresDePersonas, ahora: momentoLocal(new Date()) })));
    avisar(copiado ? 'Prioridades copiadas en Markdown: pégalas donde quieras compartirlas.' : 'No se pudieron copiar las prioridades al portapapeles.');
  },

  /** Marca o desmarca una raíz como privada. */
  marcarPrivada(id, privada) {
    if (!mutar((lista) => actualizar(lista, id, { privado: privada }))) return;
    if (privada && estado.ui.ocultarPrivadas) avisar('Ahora es privada y queda oculta. Para verla, quita «Ocultar privadas».');
  },

  cambiarPadre(id, padre) {
    const eraPrivado = idsPrivados(estado.doc.entregables).has(id);
    if (!mutar((lista) => cambiarPadre(lista, id, padre))) return;
    avisarSiDejoDeSerPrivado(id, eraPrivado);
    // También en el Mapa, donde se puede cambiar desde el detalle: la tarjeta no debe quedar dentro de una rama plegada.
    expandirHasta(id, { enElMapa: true });
    programarPintado({ mostrar: id });
  },

  /**
   * Una hoja se elimina sin preguntar; con algo colgando se confirma antes,
   * porque se lleva más de lo que se ve en la fila. Las dos se pueden deshacer.
   */
  async eliminar(id) {
    // Un clic que llega tarde puede nombrar algo que ya no está (ver `seleccionar`).
    if (!estado.derivados?.porId.has(id)) return;
    const { indice } = estado.derivados;
    const nombre = nombreDe(indice.porId.get(id));
    const cuelgan = descendientes(indice, id).length;
    if (cuelgan > 0) {
      const confirmado = await confirmar({
        titulo: `¿Eliminar «${nombre}»?`,
        mensaje: `También se ${cuelgan === 1 ? 'eliminará el entregable que cuelga' : `eliminarán los ${cuelgan} entregables que cuelgan`} de él.`,
        aceptar: 'Eliminar',
      });
      if (!confirmado) return;
    }
    if (recienCreado?.id === id) recienCreado = null;
    if (mutar((lista) => eliminar(lista, id))) avisar(`Se eliminó «${nombre}».`, { conDeshacer: true });
  },

  /**
   * Duplica el entregable con todo lo que cuelga de él (ver `duplicar`), para
   * usarlo como plantilla. No pregunta: es un solo paso de deshacer y el aviso
   * lo ofrece. La copia queda seleccionada y a la vista, plegada como el
   * original, y con su nombre listo para cambiarlo: en Gestión, el de su fila;
   * en el Mapa y en el Gantt, el del detalle.
   */
  duplicar(id) {
    if (!estado.derivados?.porId.has(id)) return;
    const { indice } = estado.derivados;
    const nombre = nombreDe(indice.porId.get(id));
    const cuelgan = descendientes(indice, id).length;
    let ids = null;
    const cambio = (lista) => {
      const duplicado = duplicar(lista, id, nuevoId);
      ids = duplicado.ids;
      return duplicado.lista;
    };
    // Usarlo de plantilla es tocarlo: el recién creado ya no se descarta por estar vacío.
    if (recienCreado?.id === id) recienCreado = null;
    if (!mutar(cambio)) return;
    const copia = ids.get(id);
    for (const conjunto of ['colapsadosGestion', 'colapsadosMapa']) {
      for (const [original, suCopia] of ids) if (estado.ui[conjunto].has(original)) estado.ui[conjunto].add(suCopia);
    }
    estado.seleccion = copia;
    expandirHasta(copia, { enElMapa: estado.ui.vista === 'mapa' });
    const aviso = asegurarVisible(copia);
    const conLoQueCuelga = cuelgan === 0 ? '' : ` con ${cuelgan === 1 ? 'el entregable que cuelga' : `los ${cuelgan} entregables que cuelgan`} de él`;
    avisar(`Se duplicó «${nombre}»${conLoQueCuelga}.${aviso ? ` ${aviso}` : ''}`, { conDeshacer: true });
    const foco = estado.ui.vista === 'gestion' ? `fila:${copia}:nombre` : `detalle:${copia}:nombre`;
    programarPintado({ foco, mostrar: copia, seleccionarTexto: true });
  },

  /** Intro y Esc en el nombre: confirmar, seguir creando o descartar lo recién creado y vacío. */
  teclaEnNombre: (id, evento, opciones) => teclaEnNombre(id, evento, opciones),

  // Atajos de teclado de la fila. Hacen lo mismo que los botones ↑ ↓ y que cambiar de padre.
  moverConTeclado: (id, delta) => moverConTeclado(id, (lista) => mover(lista, id, delta, idsQueNoSeVen())),
  meterUnNivel: (id) => moverConTeclado(id, (lista) => meterUnNivel(lista, id, idsQueNoSeVen())),
  sacarUnNivel: (id) => moverConTeclado(id, (lista) => sacarUnNivel(lista, id)),

  seleccionar(id) {
    // Un clic que llega tarde puede nombrar algo que ya no está (el recién creado que se acaba de descartar).
    if (estado.seleccion === id || (id !== null && !estado.derivados?.porId.has(id))) return;
    estado.seleccion = id;
    programarPintado();
  },

  alternar(conjunto, id) {
    const colapsados = estado.ui[conjunto];
    if (!colapsados.delete(id)) colapsados.add(id);
    programarPintado();
  },

  colapsarEnMapa(ids) {
    estado.ui.colapsadosMapa = new Set(ids);
    programarPintado();
  },

  /**
   * Pliega todas las ramas, y quedan solo las raíces, o, si no hay nada
   * desplegado a la vista, las despliega todas (ver `plegadoDeTodo`): el botón
   * de la cabecera «Entregable» y Ctrl+Mayús+Espacio. Como el triángulo, no
   * actúa con un filtro o una búsqueda, que muestran todo desplegado.
   *
   * `desde`: con el atajo, el entregable de la fila que tiene el foco. Si al
   * plegar su fila desaparece, el foco pasa al nombre de su raíz, que queda
   * seleccionada; `focoDeNombre(raiz)` da la clave de ese nombre en la vista.
   */
  alternarTodo({ desde = null, focoDeNombre = null } = {}) {
    if (!estado.doc || hayFiltro(estado.ui)) return;
    const { ramas, hayExpandido } = plegadoDeTodo(estado);
    if (ramas.length === 0) return;
    estado.ui.colapsadosGestion = new Set(hayExpandido ? ramas : []);
    const raiz = desde === null ? null : [desde, ...ancestros(estado.derivados.indice, desde)].at(-1);
    if (hayExpandido && raiz !== desde) {
      estado.seleccion = raiz;
      programarPintado({ foco: focoDeNombre(raiz), mostrar: raiz });
      return;
    }
    programarPintado();
  },

  /** Abre o cierra, en el detalle, el plegable con lo que se consulta menos. Se recuerda al recargar. */
  abrirDetalle(abierto) {
    if (estado.ui.detalleAbierto === abierto) return;
    estado.ui.detalleAbierto = abierto;
    guardarUi();
  },

  /** Cambia cómo agrupa el Gantt (`modoGantt`) o su escala (`escalaGantt`). Se recuerda al recargar. */
  ajustarGantt(cambios) {
    Object.assign(estado.ui, cambios);
    programarPintado();
  },

  /**
   * Esconde el panel de detalle tras su pestaña, o lo vuelve a mostrar, en
   * todas las vistas. Se recuerda al recargar. El foco pasa al control que hace lo
   * contrario, para seguir con el teclado donde se estaba.
   */
  esconderDetalle(escondido) {
    estado.ui.detalleEscondido = escondido;
    programarPintado({ foco: escondido ? 'mostrar-detalle' : 'detalle:esconder' });
  },

  /** Selecciona un entregable y lo deja a la vista en la vista en la que se está: despliega sus ramas y, si hace falta, quita los filtros. */
  mostrarEntregable(id) {
    if (!estado.derivados?.porId.has(id)) return;
    estado.seleccion = id;
    expandirHasta(id, { enElMapa: estado.ui.vista === 'mapa' });
    const aviso = asegurarVisible(id);
    if (aviso) avisar(aviso);
    programarPintado({ mostrar: id });
  },

  irAGestion(id) {
    estado.ui.vista = 'gestion';
    acciones.mostrarEntregable(id);
  },

  asignar: (id, persona) => mutarDoc((doc) => asignar(doc, id, persona)),
  desasignar: (id, persona) => mutarDoc((doc) => desasignar(doc, id, persona)),

  // Las tres que siguen las usa el diálogo de personas, que tapa los avisos
  // normales: devuelven null, o el mensaje del rechazo para que lo muestre él.
  agregarPersona: (nombre) => intentar((doc) => agregarPersona(doc, { id: nuevoId(doc.personas), nombre })),

  renombrarPersona: (id, nombre) => intentar((doc) => renombrarPersona(doc, id, nombre)),

  async eliminarPersona(id) {
    const cuantos = estado.doc.entregables.filter((e) => e.asignados.includes(id)).length;
    if (cuantos > 0) {
      const confirmado = await confirmar({
        titulo: `¿Eliminar a «${estado.nombresDePersonas.get(id)}»?`,
        mensaje: `Se quitará de ${cuantos === 1 ? 'el entregable que tiene asignado' : `los ${cuantos} entregables que tiene asignados`}.`,
        aceptar: 'Eliminar',
      });
      if (!confirmado) return null;
    }
    return intentar((doc) => eliminarPersona(doc, id));
  },

  abrirPersonas() {
    limpiarErrorDePersonas();
    $('dialogo-personas').showModal();
    programarPintado();
  },

  cerrarPersonas: () => $('dialogo-personas').close(),

  /** Cierra el diálogo y deja a la vista solo lo asignado a esa persona. */
  verPersona(id) {
    $('dialogo-personas').close();
    cambiarUi({ persona: id });
  },

  /** Le pone un tag al entregable en lugar del que tuviera; `null` se lo quita. */
  ponerTag: (id, tag) => mutarDoc((doc) => ponerTag(doc, id, tag)),

  // Las tres que siguen las usa el diálogo de tags y, como las de personas,
  // devuelven null o el mensaje del rechazo para que lo muestre él.
  agregarTag: (nombre, color) => intentar((doc) => agregarTag(doc, { id: nuevoId(doc.tags), nombre, color })),

  cambiarTag: (id, cambios) => intentar((doc) => cambiarTag(doc, id, cambios)),

  async eliminarTag(id) {
    // Se cuentan todos, también los ocultos: la eliminación los deja a todos sin tag.
    const cuantos = estado.doc.entregables.filter((e) => e.tag === id).length;
    if (cuantos > 0) {
      const confirmado = await confirmar({
        titulo: `¿Eliminar el tag «${estado.tags.get(id).nombre}»?`,
        mensaje: `${cuantos === 1 ? 'El entregable que lo lleva se quedará' : `Los ${cuantos} entregables que lo llevan se quedarán`} sin tag.`,
        aceptar: 'Eliminar',
      });
      if (!confirmado) return null;
    }
    return intentar((doc) => eliminarTag(doc, id));
  },

  abrirTags() {
    reiniciarDialogoDeTags();
    $('dialogo-tags').showModal();
    programarPintado();
  },

  cerrarTags: () => $('dialogo-tags').close(),

  // Las cuatro que siguen las usa el diálogo del calendario y, como las de
  // personas, devuelven null o el mensaje del rechazo para que lo muestre él.
  // Un rango es {desde, hasta, parte}; ver lib/calendario.js.
  agregarFeriado: (rango) => intentar((doc) => agregarFeriado(doc, rango)),
  quitarFeriado: (rango) => intentar((doc) => quitarFeriado(doc, rango)),
  agregarDiaLibre: (persona, rango) => intentar((doc) => agregarDiaLibre(doc, persona, rango)),
  quitarDiaLibre: (persona, rango) => intentar((doc) => quitarDiaLibre(doc, persona, rango)),

  abrirCalendario() {
    reiniciarDialogoDeCalendario();
    $('dialogo-calendario').showModal();
    programarPintado();
  },

  cerrarCalendario: () => $('dialogo-calendario').close(),

  /** Abre el diálogo para leer y escribir la nota de un entregable. */
  abrirNota(id) {
    if (estado.bloqueo) return;
    estado.notaAbierta = id;
    pintarNota($('nota-cuerpo'), contexto);
    $('dialogo-nota').showModal();
    const campo = $('nota-cuerpo').querySelector('.nota-campo');
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
  },

  cerrarNota: () => $('dialogo-nota').close(),

  /** La Ayuda no depende de los datos: se abre también sin ellos o con la página bloqueada. */
  abrirAyuda() {
    pintarAyuda($('ayuda-cuerpo'), contexto);
    $('dialogo-ayuda').showModal();
    $('ayuda-cuerpo').querySelector('[aria-current="true"]')?.focus();
  },

  cerrarAyuda: () => $('dialogo-ayuda').close(),

  /** Abre el repaso con las hojas que están pendientes en este momento. */
  abrirRepaso() {
    if (estado.bloqueo || !estado.doc) return;
    estado.repaso = { ids: hojasPorRepasar(estado.derivados), verHistorial: false };
    estado.ahora = momentoLocal(new Date());
    estado.plazos = plazosDe(estado.derivados, estado.ahora, calendarioDe(estado.doc));
    pintarRepaso($('repaso-cuerpo'), contexto);
    $('dialogo-repaso').showModal();
    $('repaso-cuerpo').querySelector('input.dias:not(:disabled)')?.focus();
  },

  cerrarRepaso: () => $('dialogo-repaso').close(),

  /**
   * Anota los totales de hoy en el historial, para comparar la próxima vez, y cierra.
   * Lo anotado es siempre de todo el trabajo, también de lo oculto; el aviso dice lo que se ve.
   */
  terminarRepaso() {
    if (!mutarDoc((doc) => anotarRepaso(doc, momentoLocal(new Date())))) return;
    $('dialogo-repaso').close();
    avisar(`Repaso anotado: faltan ${formatoDias(estado.derivados.resumen.total.confirmados)}.`);
  },

  /** Copia al portapapeles el resumen en texto de un entregable con sus hijos o, sin `id`, el de todas las raíces. */
  async copiarResumen(id = null) {
    if (!estado.doc) return;
    const ahora = momentoLocal(new Date());
    const resumen = resumenes(estado.derivados, plazosDe(estado.derivados, ahora, calendarioDe(estado.doc)), ahora);
    const copiado = await copiarTexto(id === null ? resumen.general() : resumen.deEntregable(id));
    avisar(copiado ? 'Resumen copiado: pégalo donde quieras compartirlo.' : 'No se pudo copiar el resumen al portapapeles.');
  },

  alternarHistorialDeRepasos() {
    estado.repaso.verHistorial = !estado.repaso.verHistorial;
    programarPintado();
  },

  repintar: () => programarPintado(),
  avisar: (mensaje) => avisar(mensaje),
};

/**
 * Las acciones que cambian la forma del árbol: crear, mover, cambiar de nivel o
 * de padre, duplicar y eliminar. Con el foco puesto no hacen nada más que
 * avisar (ver `noSeReorganiza`); «+ Raíz» e Intro pasan por `crearEntregable`,
 * que mira lo mismo.
 */
const REORGANIZAN = ['crearHijo', 'crearHijoConTeclado', 'mover', 'moverConTeclado', 'meterUnNivel', 'sacarUnNivel', 'cambiarPadre', 'duplicar', 'eliminar'];
for (const nombre of REORGANIZAN) {
  const accion = acciones[nombre];
  acciones[nombre] = (...argumentos) => (noSeReorganiza() ? undefined : accion(...argumentos));
}

// ---------------------------------------------------------------------------
// Pintado
// ---------------------------------------------------------------------------

const contexto = { estado, acciones };
const mapa = crearMapa($('vista-mapa'), contexto);
const gantt = crearGantt($('vista-gantt'), contexto);

let cuadro = null;
let focoPedido = null;
let mostrarPedido = null;
/** Si al dar `focoPedido` se selecciona además el texto del campo, para escribir encima (el nombre de una copia). */
let textoPedido = false;
/** Como `focoPedido`, sin mover el scroll para enseñar el control. */
let focoSinDesplazar = null;
/** Mientras se pinta: el foco que se pierde y se devuelve entonces no es cosa del usuario. */
let pintando = false;
/** Si el pintado espera a que se suelte el botón del ratón (ver `retenerPintado`). */
let pintadoRetenido = false;
let temporizadorDeRetencion = null;

function programarPintado({ foco, mostrar, seleccionarTexto = false } = {}) {
  if (foco) {
    focoPedido = foco;
    textoPedido = seleccionarTexto;
  }
  if (mostrar) mostrarPedido = mostrar;
  if (pintadoRetenido) return;
  cuadro ??= requestAnimationFrame(() => {
    cuadro = null;
    pintar();
  });
}

/**
 * Deja la página sin repintar hasta que se suelte el botón del ratón, para que
 * lo que hay debajo del puntero no cambie de sitio a mitad de un clic.
 */
function retenerPintado() {
  pintadoRetenido = true;
  if (cuadro !== null) cancelAnimationFrame(cuadro);
  cuadro = null;
  // Por si el botón se suelta donde la página no se entera.
  clearTimeout(temporizadorDeRetencion);
  temporizadorDeRetencion = setTimeout(liberarPintado, 2000);
}

function liberarPintado() {
  clearTimeout(temporizadorDeRetencion);
  if (!pintadoRetenido) return;
  pintadoRetenido = false;
  programarPintado();
}

function darFoco(clave, opciones) {
  const control = document.querySelector(`[data-foco="${CSS.escape(clave)}"]`);
  if (!control) return;
  // Un control dentro de un plegable cerrado no puede recibir el foco: se abre el plegable.
  const plegable = control.closest('details:not([open])');
  if (plegable) {
    plegable.open = true;
    // El del detalle se recuerda abierto, para que el próximo repintado no lo vuelva a cerrar.
    if (plegable.closest('#detalle')) acciones.abrirDetalle(true);
  }
  control.focus(opciones);
}

function pintar() {
  pintando = true;
  try {
    pintarTodo();
  } finally {
    pintando = false;
  }
}

function pintarTodo() {
  const { ui } = estado;
  estado.ahora = momentoLocal(new Date());
  estado.plazos = estado.doc ? plazosDe(estado.derivados, estado.ahora, calendarioDe(estado.doc)) : new Map();
  // Los números de prioridad son del foco activo, que puede cambiar sin cambiar los datos: se sacan en cada pintado.
  estado.numerosDelFoco = estado.doc ? new Map(ordenDelFoco(focoActivo(estado), estado.derivados.indice).map((id, i) => [id, i + 1])) : new Map();
  // Un repintado que cambia de sitio una fila le quita el foco a su control; se lo devolvemos al final.
  const conFoco = document.activeElement?.dataset?.foco;

  for (const boton of $('vistas').children) boton.setAttribute('aria-pressed', String(boton.dataset.vista === ui.vista));
  for (const boton of $('filtros').children) boton.setAttribute('aria-pressed', String(boton.dataset.filtro === ui.filtro));
  $('solo-pendientes').checked = ui.soloPendientes;
  // El conmutador solo aparece si hay algo que ocultar.
  $('conmutador-privadas').hidden = !estado.doc?.entregables.some(esRaizPrivada);
  $('conmutador-privadas').classList.toggle('activo', ui.ocultarPrivadas);
  $('ocultar-privadas').checked = ui.ocultarPrivadas;
  if ($('buscar').value !== ui.busqueda) $('buscar').value = ui.busqueda;
  const personas = estado.doc ? ordenarPersonas(estado.doc.personas) : [];
  $('filtro-persona').hidden = personas.length === 0;
  $('filtro-persona').classList.toggle('activo', ui.persona !== '');
  pintarEn(
    $('filtro-persona'),
    h('option', { value: '', selected: ui.persona === '' }, 'Todas las personas'),
    personas.map((p) => h('option', { value: p.id, selected: ui.persona === p.id }, p.nombre)),
  );
  pintarFoco();
  if (location.hash.slice(1) !== ui.vista) history.replaceState(null, '', `#${ui.vista}`);

  pintarAviso();
  // Un bloqueo deja de guardar: no se sigue escribiendo una nota que se perdería, y el aviso queda a la vista.
  for (const id of ['dialogo-nota', 'dialogo-repaso']) if (estado.bloqueo && $(id).open) $(id).close();
  const hayDatos = estado.doc !== null;
  for (const id of ['resumen', 'vista-gestion', 'vista-mapa', 'vista-gantt', 'detalle', 'mostrar-detalle']) $(id).inert = Boolean(estado.bloqueo);
  $('vista-gestion').hidden = !hayDatos || ui.vista !== 'gestion';
  $('vista-mapa').hidden = !hayDatos || ui.vista !== 'mapa';
  // Un globo del Gantt abierto no debe quedarse flotando sobre otra vista.
  if (ui.vista !== 'gantt') gantt.ocultarGlobo();
  $('vista-gantt').hidden = !hayDatos || ui.vista !== 'gantt';
  $('resumen').hidden = !hayDatos;
  for (const id of ['abrir-repaso', 'abrir-personas', 'abrir-tags', 'abrir-calendario', 'exportar', 'crear-raiz']) $(id).disabled = !hayDatos || Boolean(estado.bloqueo);
  const sinReorganizar = motivoParaNoReorganizar(estado);
  if (sinReorganizar) $('crear-raiz').disabled = true;
  $('crear-raiz').title = sinReorganizar ?? '';

  // Un control del detalle no puede recibir el foco con el detalle escondido: si se le pide, el detalle se muestra solo.
  if ([focoPedido, focoSinDesplazar].some((clave) => clave?.startsWith('detalle:'))) ui.detalleEscondido = false;
  // El detalle es el mismo panel en todas las vistas. En Gestión está siempre (sin
  // selección dice qué hacer); en el Mapa y en el Gantt, solo con algo
  // seleccionado, y si no la vista ocupa todo. Escondido, queda la pestaña para volver a mostrarlo.
  const haySeleccion = hayDatos && estado.seleccion !== null && estado.derivados.porId.has(estado.seleccion);
  const conDetalle = hayDatos && (ui.vista === 'gestion' || haySeleccion);
  $('detalle').hidden = !conDetalle || ui.detalleEscondido;
  $('mostrar-detalle').hidden = !conDetalle || !ui.detalleEscondido;
  if (!hayDatos) return;

  pintarResumen();
  // El detalle antes que el mapa y el Gantt: lo que ocupa decide su tamaño, y
  // lo miden para dejar lo seleccionado a la vista.
  pintarDetalle($('detalle'), contexto);
  if (ui.vista === 'gestion') pintarTabla($('tabla'), contexto);
  else if (ui.vista === 'mapa') mapa.pintar(contexto);
  else gantt.pintar(contexto);
  if ($('dialogo-personas').open) pintarPersonas($('personas-cuerpo'), contexto);
  if ($('dialogo-tags').open) pintarTags($('tags-cuerpo'), contexto);
  if ($('dialogo-calendario').open) pintarCalendario($('calendario-cuerpo'), contexto);
  if ($('dialogo-focos').open) pintarFocos($('focos-cuerpo'), contexto);
  if ($('dialogo-prioridades').open) pintarPrioridades($('prioridades-cuerpo'), contexto);
  if ($('dialogo-nota').open) pintarNota($('nota-cuerpo'), contexto);
  if ($('dialogo-repaso').open) pintarRepaso($('repaso-cuerpo'), contexto);
  if ($('dialogo-ayuda').open) pintarAyuda($('ayuda-cuerpo'), contexto);

  if (focoPedido) {
    darFoco(focoPedido);
    if (textoPedido && document.activeElement?.dataset.foco === focoPedido) document.activeElement.select?.();
  } else if (focoSinDesplazar) darFoco(focoSinDesplazar, { preventScroll: true });
  else if (conFoco && document.activeElement === document.body) darFoco(conFoco);
  focoPedido = null;
  textoPedido = false;
  focoSinDesplazar = null;
  if (mostrarPedido) {
    document.querySelector(`tr[data-id="${CSS.escape(mostrarPedido)}"]`)?.scrollIntoView({ block: 'nearest' });
    mostrarPedido = null;
  }
  guardarUi();
}

/**
 * El control del foco, en la barra: un botón que dice el foco activo y cuántos
 * entregables hay marcados en él a la vista y, pulsado, que el foco está
 * puesto; sin marcas no se puede pulsar, y su título explica cómo marcar.
 * Pegada a él, la flecha de su menú (ver `pintarMenuDeFocos`). Con un solo
 * foco, que se llama «Foco» mientras no se le cambie el nombre, se lee como
 * antes de que hubiera varios: «Foco · 3».
 */
function pintarFoco() {
  $('control-foco').hidden = !estado.doc;
  if (!estado.doc) return;
  const foco = focoActivo(estado);
  const cuantos = marcados(estado.derivados.indice, foco.id).length;
  const boton = $('alternar-foco');
  boton.disabled = cuantos === 0;
  boton.setAttribute('aria-pressed', String(estado.ui.focoPuesto));
  // El nombre se recorta si es largo (ver `.foco-nombre` en estilos.css); la cuenta, nunca.
  pintarEn(boton, h('span', { class: 'foco-nombre' }, foco.nombre), cuantos > 0 && h('span', ` · ${cuantos}`));
  const donde = nombreDelFoco(estado);
  const enDonde = donde === 'foco' ? '' : ` en ${donde}`;
  const loMarcado = `lo marcado${enDonde} (${cuantos === 1 ? '1 entregable' : `${cuantos} entregables`})`;
  if (cuantos === 0) boton.title = sinMarcas();
  else if (estado.ui.focoPuesto) boton.title = `Se ve solo ${loMarcado}, lo que cuelga de ello y lo pendiente que lo bloquea; sus ancestros, atenuados. Pulsa para verlo todo (Ctrl+Mayús+.).`;
  else boton.title = `Ver solo ${loMarcado}, lo que cuelga de ello y lo pendiente que lo bloquea (Ctrl+Mayús+.).`;
  pintarMenuDeFocos(foco, cuantos);
}

/**
 * El menú del foco: los focos, con el activo señalado y cuántos tiene marcados
 * cada uno a la vista (elegir uno lo hace activo), quitar las marcas del activo,
 * las prioridades del activo y el diálogo para crear, renombrar y eliminar focos. Las opciones llevan
 * `data-id`: si se repinta con el menú abierto, la que tiene el foco lo conserva.
 */
function pintarMenuDeFocos(activo, cuantos) {
  const { indice } = estado.derivados;
  const bloqueado = Boolean(estado.bloqueo);
  pintarEn(
    $('menu-focos'),
    estado.doc.focos.map((foco) => {
      const suyos = marcados(indice, foco.id).length;
      return h(
        'button',
        {
          type: 'button',
          role: 'menuitemradio',
          class: 'menu-foco',
          'aria-checked': String(foco.id === activo.id),
          title: foco.nombre,
          dataset: { id: `foco:${foco.id}` },
          onclick: () => acciones.elegirFoco(foco.id),
        },
        h('span', { class: 'foco-nombre' }, foco.nombre),
        h('span', { class: 'menu-foco-cuenta' }, String(suyos)),
      );
    }),
    h('hr', { class: 'menu-separador', dataset: { id: 'separador' } }),
    h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        class: 'menu-quitar',
        disabled: cuantos === 0 || bloqueado,
        title: `Sacar de «${activo.nombre}» todo lo marcado en él, de una vez. Los demás focos no cambian. Se deshace con Ctrl+Z.`,
        dataset: { id: 'quitar-marcas' },
        onclick: () => acciones.quitarMarcasDelActivo(),
      },
      h('span', 'Quitar las marcas de '),
      h('span', { class: 'foco-nombre' }, `«${activo.nombre}»`),
    ),
    h(
      'button',
      {
        type: 'button',
        role: 'menuitem',
        title: `Lo marcado en «${activo.nombre}», en orden de prioridad, con lo que necesita antes y lo que incluye; reordenarlo y copiarlo en Markdown`,
        dataset: { id: 'prioridades' },
        onclick: () => acciones.abrirPrioridades(),
      },
      'Prioridades…',
    ),
    h(
      'button',
      { type: 'button', role: 'menuitem', disabled: bloqueado, title: 'Crear focos, cambiarles el nombre o eliminarlos', dataset: { id: 'gestionar' }, onclick: () => acciones.abrirFocos() },
      'Gestionar focos…',
    ),
  );
}

function dato(rotulo, valor) {
  return h('div', { class: 'dato' }, h('dd', valor), h('dt', rotulo));
}

function grupoDeResumen(titulo, suma, clase, duracion = null, alCopiar = null) {
  const fueraDeLaCuenta = [
    suma.hechos > 0 && `${formatoDias(suma.hechos)} ya hechos`,
    suma.despriorizados > 0 && `${formatoDias(suma.despriorizados)} despriorizados`,
  ].filter(Boolean);
  return h(
    'div',
    { class: ['resumen-grupo', clase] },
    h('h2', titulo, alCopiar && h('button', { type: 'button', class: 'enlace copiar-resumen', title: 'Copia un resumen en texto de todas las raíces, para compartirlo por chat o por correo', onclick: alCopiar }, 'Copiar resumen')),
    h(
      'dl',
      dato('Días confirmados', formatoDias(suma.confirmados)),
      dato(suma.noDefinidas === 1 ? 'Hoja no definida' : 'Hojas no definidas', String(suma.noDefinidas)),
      dato(suma.incompletas === 1 ? 'Rama con desglose incompleto' : 'Ramas con desglose incompleto', String(suma.incompletas)),
    ),
    fueraDeLaCuenta.length > 0 && h('p', { class: 'resumen-hechos' }, `No cuentan: ${fueraDeLaCuenta.join(' y ')}.`),
    duracion && h('p', { class: 'resumen-hechos' }, duracion),
  );
}

function pintarResumen() {
  const { total, alta, duracion } = estado.derivados.resumen;
  // La duración solo dice algo cuando hay trabajo en paralelo: si no, es la suma de los días.
  const textoDeDuracion = duracion.dias === total.confirmados ? null : `Con lo que se hace en paralelo, dura ${total.noDefinidas > 0 || total.incompletas > 0 ? 'al menos ' : ''}${formatoDias(duracion.dias)}.`;
  pintarEn($('resumen'), grupoDeResumen('Todo lo pendiente', total, null, textoDeDuracion, () => acciones.copiarResumen()), grupoDeResumen('Solo criticidad Alta', alta, 'de-alta'));
}

const TITULO_DE_BLOQUEO = {
  danado: 'El archivo de datos está dañado. No se ha modificado ni se va a sobrescribir.',
  conflicto: 'Los datos cambiaron fuera de esta pestaña, y esta dejó de guardar para no pisarlos.',
  invalido: 'El servidor rechazó los datos de esta pestaña y no los guardó.',
  conexion: 'Sin conexión con el servidor local.',
};

const AYUDA_DE_BLOQUEO = {
  danado: 'Corrige el archivo o muévelo a otro sitio (se empezaría de cero) y vuelve a intentar.',
  conflicto: 'Al recargar verás la versión guardada; lo último que cambiaste aquí se pierde.',
  invalido: 'Recarga para volver a la versión guardada.',
  conexion: 'Arráncalo con «pnpm start» y vuelve a intentar.',
};

function pintarAviso() {
  const aviso = $('aviso');
  const { bloqueo } = estado;
  aviso.hidden = !bloqueo;
  if (!bloqueo) return;
  pintarEn(
    aviso,
    h('strong', TITULO_DE_BLOQUEO[bloqueo.tipo]),
    bloqueo.ruta && h('p', 'Archivo: ', h('code', bloqueo.ruta)),
    bloqueo.tipo !== 'conflicto' && bloqueo.mensaje && h('p', bloqueo.mensaje),
    bloqueo.detalle?.length > 0 && h('ul', bloqueo.detalle.map((linea) => h('li', linea))),
    h('p', AYUDA_DE_BLOQUEO[bloqueo.tipo]),
    h('button', { type: 'button', onclick: cargar }, bloqueo.tipo === 'conflicto' || bloqueo.tipo === 'invalido' ? 'Recargar datos' : 'Reintentar'),
  );
}

/** Deja un texto en el portapapeles. Devuelve si se pudo. */
async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sin permiso o sin esa función: se copia a la antigua, desde un campo que no se ve.
  }
  const campo = h('textarea', { readonly: true, 'aria-hidden': 'true' });
  campo.value = texto;
  campo.style.position = 'fixed';
  campo.style.opacity = '0';
  (document.querySelector('dialog[open]') ?? document.body).append(campo);
  campo.select();
  let copiado = false;
  try {
    copiado = document.execCommand('copy');
  } catch {
    copiado = false;
  }
  campo.remove();
  return copiado;
}

let temporizadorDeAviso = null;
/** Si la tostada a la vista ofrece deshacer lo que anuncia. */
let tostadaConDeshacer = false;

/** `conDeshacer`: el aviso lleva un botón para deshacer el último cambio, que es el que anuncia. */
function avisar(mensaje, { conDeshacer = false } = {}) {
  const tostada = $('tostada');
  // Un diálogo abierto tapa la página: el aviso se muestra dentro de él.
  const destino = document.querySelector('dialog[open]') ?? document.body;
  if (tostada.parentElement !== destino) destino.append(tostada);
  pintarEn(tostada, mensaje, conDeshacer && h('button', { type: 'button', class: 'tostada-boton', onclick: deshacerCambio }, 'Deshacer'));
  tostadaConDeshacer = conDeshacer;
  tostada.hidden = false;
  clearTimeout(temporizadorDeAviso);
  temporizadorDeAviso = setTimeout(ocultarTostada, conDeshacer ? 8000 : 6000);
}

function ocultarTostada() {
  clearTimeout(temporizadorDeAviso);
  $('tostada').hidden = true;
  tostadaConDeshacer = false;
}

/** `peligro`: el botón de aceptar va en rojo, para lo que se lleva algo por delante (eliminar). */
function confirmar({ titulo, mensaje, aceptar, peligro = true }) {
  const dialogo = $('dialogo');
  $('dialogo-titulo').textContent = titulo;
  $('dialogo-mensaje').textContent = mensaje;
  $('dialogo-aceptar').textContent = aceptar;
  $('dialogo-aceptar').className = peligro ? 'peligro' : 'primario';
  dialogo.returnValue = 'cancelar';
  return new Promise((resolve) => {
    dialogo.addEventListener('close', () => resolve(dialogo.returnValue === 'aceptar'), { once: true });
    dialogo.showModal();
    $('dialogo-cancelar').focus();
  });
}

// ---------------------------------------------------------------------------
// Barra superior
// ---------------------------------------------------------------------------

function cambiarUi(cambios) {
  Object.assign(estado.ui, cambios);
  if (estado.doc) estado.filtrado = filtrar(estado.derivados, estado.ui);
  programarPintado();
}

$('vistas').addEventListener('click', (evento) => {
  const vista = evento.target.closest('button')?.dataset.vista;
  if (vista) cambiarUi({ vista });
});

$('filtros').addEventListener('click', (evento) => {
  const filtro = evento.target.closest('button')?.dataset.filtro;
  if (filtro) cambiarUi({ filtro });
});

$('solo-pendientes').addEventListener('change', (evento) => cambiarUi({ soloPendientes: evento.target.checked }));

// No es un filtro más: cambia el documento que se muestra, así que todo se calcula de nuevo.
$('ocultar-privadas').addEventListener('change', (evento) => {
  estado.ui.ocultarPrivadas = evento.target.checked;
  // Una tostada a la vista puede nombrar algo privado («Se eliminó «…»», por ejemplo).
  if (estado.ui.ocultarPrivadas) ocultarTostada();
  // Si lo único marcado era privado, el foco se quita y se dice (sin nombrar nada).
  const avisoDeFoco = estado.doc ? recalcular() : null;
  if (avisoDeFoco) avisar(avisoDeFoco);
  programarPintado();
});

$('filtro-persona').addEventListener('change', (evento) => cambiarUi({ persona: evento.target.value }));


$('abrir-personas').addEventListener('click', acciones.abrirPersonas);

$('abrir-tags').addEventListener('click', acciones.abrirTags);

$('abrir-calendario').addEventListener('click', acciones.abrirCalendario);

$('abrir-repaso').addEventListener('click', acciones.abrirRepaso);

$('abrir-ayuda').addEventListener('click', acciones.abrirAyuda);

/**
 * Un menú de la barra: «Más» (lo que se usa menos) y el del foco. Es un
 * `popover`, así que el navegador ya lo cierra al hacer clic fuera y con Esc,
 * devuelve el foco a su botón y, al abrir uno, cierra el otro. Aquí se coloca
 * bajo su botón (`colocar` recibe el rectángulo del botón), se cierra al
 * elegir o al salir de él con Tab y se recorre con las flechas. Al abrirse, el
 * foco va a la opción marcada (el foco activo) o a la primera.
 */
function prepararMenu(menu, boton, colocar) {
  const opciones = () => [...menu.querySelectorAll('[role^="menuitem"]:not(:disabled)')];
  const cerrar = () => {
    if (menu.matches(':popover-open')) menu.hidePopover();
  };
  menu.addEventListener('beforetoggle', (evento) => {
    if (evento.newState === 'open') colocar(boton.getBoundingClientRect());
  });
  menu.addEventListener('toggle', (evento) => {
    const abierto = evento.newState === 'open';
    boton.setAttribute('aria-expanded', String(abierto));
    if (abierto) (menu.querySelector('[aria-checked="true"]:not(:disabled)') ?? opciones()[0])?.focus();
  });
  // Se cierra antes de hacer lo elegido: si eso abre un diálogo, al cerrarlo el foco vuelve a su botón.
  menu.addEventListener('click', (evento) => {
    if (evento.target.closest('[role^="menuitem"]')) cerrar();
  }, true);
  menu.addEventListener('keydown', (evento) => {
    const lista = opciones();
    const actual = lista.indexOf(document.activeElement);
    const destino = { ArrowDown: actual + 1, ArrowUp: actual - 1, Home: 0, End: lista.length - 1 }[evento.key];
    if (destino === undefined || lista.length === 0) return;
    evento.preventDefault();
    lista.at(destino % lista.length).focus();
  });
  menu.addEventListener('focusout', (evento) => {
    // Al pulsar dentro del menú el foco puede irse a ninguna parte (en Safari un
    // clic no enfoca botones): cerrarlo ahí haría que el clic no llegue a la opción.
    if (punteroPulsado && menu.contains(destinoDelPuntero)) return;
    if (!menu.contains(evento.relatedTarget) && evento.relatedTarget !== boton) cerrar();
  });
  window.addEventListener('resize', cerrar);
}

// «Más», alineado por la derecha con su botón, que está cerca del borde de la ventana.
const menuMas = $('menu-mas');
prepararMenu(menuMas, $('abrir-mas'), (boton) => {
  menuMas.style.top = `${boton.bottom + 4}px`;
  menuMas.style.right = `${document.documentElement.clientWidth - boton.right}px`;
});

// El del foco, alineado por la izquierda con el control entero (el botón y su flecha).
const menuFocos = $('menu-focos');
prepararMenu(menuFocos, $('abrir-focos'), (boton) => {
  menuFocos.style.top = `${boton.bottom + 4}px`;
  menuFocos.style.left = `${$('control-foco').getBoundingClientRect().left}px`;
});

$('alternar-foco').addEventListener('click', () => acciones.alternarFoco());

// Ctrl+Mayús+. pone o quita el foco desde cualquier sitio, como el botón (Ctrl+.
// sin Mayús es de las filas de Gestión: ver vista-gestion.js). Con un diálogo
// abierto no cambia la página de detrás.
document.addEventListener('keydown', (evento) => {
  if (evento.defaultPrevented || atajoDeFoco(evento) !== 'foco') return;
  if (document.querySelector('dialog[open]')) return;
  evento.preventDefault();
  acciones.alternarFoco();
});

// También se cierra con Escape. Lo cambiado en el repaso ya está guardado; cerrar así solo deja sin anotar los totales.
$('dialogo-repaso').addEventListener('close', () => {
  estado.repaso = null;
  programarPintado();
});

// También se cierra con Escape: al cerrarse, la página se pone al día con lo escrito.
$('dialogo-nota').addEventListener('close', () => {
  estado.notaAbierta = null;
  programarPintado();
});

$('buscar').addEventListener('input', (evento) => cambiarUi({ busqueda: evento.target.value }));
$('buscar').addEventListener('keydown', (evento) => {
  if (evento.key !== 'Escape' || estado.ui.busqueda === '') return;
  evento.preventDefault();
  cambiarUi({ busqueda: '' });
});

$('crear-raiz').addEventListener('click', () => crearEntregable(null));

$('mostrar-detalle').addEventListener('click', () => acciones.esconderDetalle(false));

$('exportar').addEventListener('click', () => {
  // `todos`: con lo privado oculto, sus separadores siguen separando los grupos (ver lib/separadores.js).
  const markdown = exportarMarkdown(estado.docALaVista.entregables, { personas: estado.doc.personas, tags: estado.doc.tags, todos: estado.doc.entregables });
  const direccion = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown;charset=utf-8' }));
  const enlace = h('a', { href: direccion, download: 'entregables.md' });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(direccion), 1000);
});

window.addEventListener('hashchange', () => {
  const vista = location.hash.slice(1);
  if (VISTAS.includes(vista) && vista !== estado.ui.vista) cambiarUi({ vista });
});

cargar();
