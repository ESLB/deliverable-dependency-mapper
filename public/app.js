// Estado de la página, carga y guardado, y la barra superior. Las dos vistas
// reciben el estado y un conjunto de acciones; ninguna toca los datos por su cuenta.

import { actualizar, agregarDependencia, ancestros, cambiarPadre, crear, descendientes, eliminar, mover, nuevoId, quitarDependencia } from '/lib/arbol.js';
import { FILTROS, filtrar, hayFiltro } from '/lib/filtros.js';
import { momentoLocal } from '/lib/fechas.js';
import { exportarMarkdown } from '/lib/markdown.js';
import { agregarPersona, asignar, desasignar, eliminarPersona, ordenarPersonas, renombrarPersona, solapesDePersonas } from '/lib/personas.js';
import { plazosDe } from '/lib/plazo.js';
import { documentoSinPrivados, esRaizPrivada, idsPrivados } from '/lib/privado.js';
import { anotarDias, anotarRepaso, darPorRevisado, hojasPorRepasar } from '/lib/repaso.js';
import { CRITICIDAD_RAIZ_NUEVA } from '/lib/reglas.js';
import { resumenes } from '/lib/resumen.js';
import { derivar, formatoDias } from '/lib/sumas.js';
import { agregarTag, cambiarTag, eliminarTag, ponerTag } from '/lib/tags.js';
import { h, pintarEn } from './dom.js';
import { nombreDe } from './piezas.js';
import { pintarGestion } from './vista-gestion.js';
import { crearMapa } from './vista-mapa.js';
import { pintarNota } from './vista-nota.js';
import { limpiarErrorDePersonas, pintarPersonas } from './vista-personas.js';
import { pintarRepaso } from './vista-repaso.js';
import { pintarTags, reiniciarDialogoDeTags } from './vista-tags.js';

const CLAVE_UI = 'entregables.ui.v1';
const VISTAS = ['gestion', 'mapa'];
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
  ui: cargarUi(),
};

// ---------------------------------------------------------------------------
// Preferencias de la interfaz (no son datos: viven en el navegador)
// ---------------------------------------------------------------------------

function cargarUi() {
  // `busqueda` y `persona` no se guardan: al recargar se empieza sin buscar y viendo a todas las personas.
  const ui = { vista: 'gestion', filtro: 'todos', busqueda: '', persona: '', soloPendientes: false, ocultarPrivadas: false, colapsadosGestion: new Set(), colapsadosMapa: new Set() };
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_UI)) ?? {};
    if (VISTAS.includes(guardada.vista)) ui.vista = guardada.vista;
    if (FILTROS.includes(guardada.filtro)) ui.filtro = guardada.filtro;
    ui.soloPendientes = guardada.soloPendientes === true;
    // Se recuerda: recargar la página mientras se comparte la pantalla no debe enseñar lo privado.
    ui.ocultarPrivadas = guardada.ocultarPrivadas === true;
    ui.colapsadosGestion = new Set(guardada.colapsadosGestion ?? []);
    ui.colapsadosMapa = new Set(guardada.colapsadosMapa ?? []);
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

function recalcular() {
  estado.ocultos = estado.ui.ocultarPrivadas ? idsPrivados(estado.doc.entregables) : new Set();
  estado.docALaVista = documentoSinPrivados(estado.doc, estado.ocultos);
  estado.derivados = derivar(estado.docALaVista.entregables);
  estado.solapes = solapesDePersonas(estado.derivados);
  estado.nombresDePersonas = new Map(estado.doc.personas.map((p) => [p.id, p.nombre]));
  if (!estado.nombresDePersonas.has(estado.ui.persona)) estado.ui.persona = '';
  estado.tags = new Map(estado.doc.tags.map((tag) => [tag.id, tag]));
  estado.filtrado = filtrar(estado.derivados, estado.ui);
  if (estado.seleccion && !estado.derivados.porId.has(estado.seleccion)) estado.seleccion = null;
}

async function cargar() {
  let respuesta;
  try {
    respuesta = await (await fetch('/api/datos')).json();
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
  estado.bloqueo = null;
  sucio = false;
  recalcular();
  mostrarGuardado('guardado');
  pintar();
}

function bloquear(bloqueo) {
  estado.bloqueo = bloqueo;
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
      headers: { 'Content-Type': 'application/json' },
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
 * Aplica un cambio puro al documento, sin avisar ni repintar.
 * @returns {string|null} null si se aplicó, o el mensaje de la regla que lo rechazó
 */
function intentar(cambio) {
  if (estado.bloqueo || !estado.doc) return 'Ahora mismo no se puede editar.';
  let nuevo;
  try {
    nuevo = cambio(estado.doc);
  } catch (error) {
    return sinNombrarLoOculto(error.message);
  }
  if (nuevo !== estado.doc) {
    estado.doc = nuevo;
    recalcular();
    marcarSucio();
  }
  return null;
}

/**
 * Aplica un cambio puro al documento. Si la regla lo rechaza, avisa y repinta
 * para que los controles vuelvan a mostrar el valor real.
 */
function mutarDoc(cambio, { silencioso = false } = {}) {
  if (estado.bloqueo || !estado.doc) return false;
  const rechazo = intentar(cambio);
  if (rechazo) avisar(rechazo);
  if (rechazo || !silencioso) programarPintado();
  return !rechazo;
}

/** Como `mutarDoc`, para los cambios que solo tocan la lista de entregables. */
function mutar(cambio, opciones) {
  return mutarDoc((doc) => {
    const nueva = cambio(doc.entregables);
    return nueva === doc.entregables ? doc : { ...doc, entregables: nueva };
  }, opciones);
}

function expandirHasta(id) {
  const { indice } = estado.derivados;
  for (const ancestro of ancestros(indice, id)) estado.ui.colapsadosGestion.delete(ancestro);
}

/** Si los filtros o la búsqueda esconden al entregable, los quita. */
function asegurarVisible(id) {
  if (estado.filtrado.visibles.has(id)) return;
  const habia = hayFiltro(estado.ui);
  estado.ui.filtro = 'todos';
  estado.ui.busqueda = '';
  estado.ui.persona = '';
  if (!estado.derivados.porId.get(id).pendiente) estado.ui.soloPendientes = false;
  estado.filtrado = filtrar(estado.derivados, estado.ui);
  avisar(habia ? 'Se quitaron los filtros y la búsqueda para mostrar el entregable.' : 'Se quitó «Solo pendientes» para mostrar el entregable.');
}

function crearEntregable(padre) {
  const id = nuevoId(estado.doc?.entregables ?? []);
  const criticidad = padre === null ? CRITICIDAD_RAIZ_NUEVA : null;
  if (!mutar((lista) => crear(lista, { id, padre, criticidad }))) return;
  estado.ui.vista = 'gestion';
  estado.seleccion = id;
  expandirHasta(id);
  asegurarVisible(id);
  programarPintado({ foco: `fila:${id}:nombre`, mostrar: id });
}

const acciones = {
  crearHijo: (padre) => crearEntregable(padre),

  /** `silencioso`: guarda sin repintar, para no interrumpir mientras se escribe. */
  actualizar: (id, cambios, opciones) => mutar((lista) => actualizar(lista, id, cambios), opciones),

  /** Los días de un entregable. En una hoja son los que le faltan, y el cambio la deja revisada ahora. */
  cambiarDias: (id, dias) => mutar((lista) => anotarDias(lista, id, dias, momentoLocal(new Date()))),

  /** Lo que le falta a la hoja sigue igual: solo anota que se revisó ahora. */
  darPorRevisado: (id) => mutar((lista) => darPorRevisado(lista, id, momentoLocal(new Date()))),

  /** Entre los hermanos que se ven: pasa de largo a las raíces privadas ocultas. */
  mover: (id, delta) => mutar((lista) => mover(lista, id, delta, estado.ocultos)),

  // Las dependencias se cambian de una en una y por id: la lista que se ve de un
  // entregable puede no tener las que apuntan a algo oculto, y no hay que perderlas.
  agregarDependencia: (id, otro) => mutar((lista) => agregarDependencia(lista, id, otro)),
  quitarDependencia: (id, otro) => mutar((lista) => quitarDependencia(lista, id, otro)),

  /** Marca o desmarca una raíz como privada. */
  marcarPrivada(id, privada) {
    if (!mutar((lista) => actualizar(lista, id, { privado: privada }))) return;
    if (privada && estado.ui.ocultarPrivadas) avisar('Ahora es privada y queda oculta. Para verla, quita «Ocultar privadas».');
  },

  cambiarPadre(id, padre) {
    if (!mutar((lista) => cambiarPadre(lista, id, padre))) return;
    expandirHasta(id);
    programarPintado({ mostrar: id });
  },

  async eliminar(id) {
    const { indice } = estado.derivados;
    const entregable = indice.porId.get(id);
    const cuelgan = descendientes(indice, id).length;
    const confirmado = await confirmar({
      titulo: `¿Eliminar «${nombreDe(entregable)}»?`,
      mensaje:
        cuelgan === 0
          ? 'No se puede deshacer.'
          : `También se ${cuelgan === 1 ? 'eliminará el entregable que cuelga' : `eliminarán los ${cuelgan} entregables que cuelgan`} de él. No se puede deshacer.`,
      aceptar: 'Eliminar',
    });
    if (confirmado) mutar((lista) => eliminar(lista, id));
  },

  seleccionar(id) {
    if (estado.seleccion === id) return;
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

  irAGestion(id) {
    estado.ui.vista = 'gestion';
    estado.seleccion = id;
    expandirHasta(id);
    asegurarVisible(id);
    programarPintado({ mostrar: id });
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
        mensaje: `Se quitará de ${cuantos === 1 ? 'el entregable que tiene asignado' : `los ${cuantos} entregables que tiene asignados`}. No se puede deshacer.`,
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
        mensaje: `${cuantos === 1 ? 'El entregable que lo lleva se quedará' : `Los ${cuantos} entregables que lo llevan se quedarán`} sin tag. No se puede deshacer.`,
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

  /** Abre el repaso con las hojas que están pendientes en este momento. */
  abrirRepaso() {
    if (estado.bloqueo || !estado.doc) return;
    estado.repaso = { ids: hojasPorRepasar(estado.derivados), verHistorial: false };
    estado.ahora = momentoLocal(new Date());
    estado.plazos = plazosDe(estado.derivados, estado.ahora);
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
    const resumen = resumenes(estado.derivados, plazosDe(estado.derivados, ahora), ahora);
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

// ---------------------------------------------------------------------------
// Pintado
// ---------------------------------------------------------------------------

const zonas = { tabla: $('tabla'), detalle: $('detalle') };
const contexto = { estado, acciones };
const mapa = crearMapa($('vista-mapa'), contexto);

let cuadro = null;
let focoPedido = null;
let mostrarPedido = null;

function programarPintado({ foco, mostrar } = {}) {
  if (foco) focoPedido = foco;
  if (mostrar) mostrarPedido = mostrar;
  cuadro ??= requestAnimationFrame(() => {
    cuadro = null;
    pintar();
  });
}

function darFoco(clave) {
  document.querySelector(`[data-foco="${CSS.escape(clave)}"]`)?.focus();
}

function pintar() {
  const { ui } = estado;
  estado.ahora = momentoLocal(new Date());
  estado.plazos = estado.doc ? plazosDe(estado.derivados, estado.ahora) : new Map();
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
  if (location.hash.slice(1) !== ui.vista) history.replaceState(null, '', `#${ui.vista}`);

  pintarAviso();
  // Un bloqueo deja de guardar: no se sigue escribiendo una nota que se perdería, y el aviso queda a la vista.
  for (const id of ['dialogo-nota', 'dialogo-repaso']) if (estado.bloqueo && $(id).open) $(id).close();
  const hayDatos = estado.doc !== null;
  for (const id of ['resumen', 'vista-gestion', 'vista-mapa']) $(id).inert = Boolean(estado.bloqueo);
  $('vista-gestion').hidden = !hayDatos || ui.vista !== 'gestion';
  $('vista-mapa').hidden = !hayDatos || ui.vista !== 'mapa';
  $('resumen').hidden = !hayDatos;
  for (const id of ['abrir-repaso', 'abrir-personas', 'abrir-tags', 'exportar', 'crear-raiz']) $(id).disabled = !hayDatos || Boolean(estado.bloqueo);
  if (!hayDatos) return;

  pintarResumen();
  if (ui.vista === 'gestion') pintarGestion(zonas, contexto);
  else mapa.pintar(contexto);
  if ($('dialogo-personas').open) pintarPersonas($('personas-cuerpo'), contexto);
  if ($('dialogo-tags').open) pintarTags($('tags-cuerpo'), contexto);
  if ($('dialogo-nota').open) pintarNota($('nota-cuerpo'), contexto);
  if ($('dialogo-repaso').open) pintarRepaso($('repaso-cuerpo'), contexto);

  if (focoPedido) darFoco(focoPedido);
  else if (conFoco && document.activeElement === document.body) darFoco(conFoco);
  focoPedido = null;
  if (mostrarPedido) {
    document.querySelector(`tr[data-id="${CSS.escape(mostrarPedido)}"]`)?.scrollIntoView({ block: 'nearest' });
    mostrarPedido = null;
  }
  guardarUi();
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

function avisar(mensaje) {
  const tostada = $('tostada');
  // Un diálogo abierto tapa la página: el aviso se muestra dentro de él.
  const destino = document.querySelector('dialog[open]') ?? document.body;
  if (tostada.parentElement !== destino) destino.append(tostada);
  tostada.textContent = mensaje;
  tostada.hidden = false;
  clearTimeout(temporizadorDeAviso);
  temporizadorDeAviso = setTimeout(() => {
    tostada.hidden = true;
  }, 6000);
}

function confirmar({ titulo, mensaje, aceptar }) {
  const dialogo = $('dialogo');
  $('dialogo-titulo').textContent = titulo;
  $('dialogo-mensaje').textContent = mensaje;
  $('dialogo-aceptar').textContent = aceptar;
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
  if (estado.doc) recalcular();
  programarPintado();
});

$('filtro-persona').addEventListener('change', (evento) => cambiarUi({ persona: evento.target.value }));

$('abrir-personas').addEventListener('click', acciones.abrirPersonas);

$('abrir-tags').addEventListener('click', acciones.abrirTags);

$('abrir-repaso').addEventListener('click', acciones.abrirRepaso);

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

$('exportar').addEventListener('click', () => {
  const markdown = exportarMarkdown(estado.docALaVista.entregables, { personas: estado.doc.personas, tags: estado.doc.tags });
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
