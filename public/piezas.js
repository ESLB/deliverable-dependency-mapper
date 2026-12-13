// Piezas de interfaz que comparten las dos vistas.

import { ancestros } from '/lib/arbol.js';
import { caminoHasta } from '/lib/camino.js';
import { marcados } from '/lib/filtros.js';
import { diasDeCalendarioEntre, formatoFecha, formatoFechaLargo } from '/lib/fechas.js';
import { bloquesDeNota, textoPlanoDeNota } from '/lib/notas.js';
import { ETIQUETAS } from '/lib/reglas.js';
import { formatoDias } from '/lib/sumas.js';
import { h } from './dom.js';

export const nombreDe = (entregable) => entregable.nombre.trim() || '(sin nombre)';

// ---------------------------------------------------------------------------
// Focos
// ---------------------------------------------------------------------------
//
// Lo que se marca va siempre al foco activo (`ui.focoActivo`, que app.js
// mantiene apuntando a uno que existe). Con un solo foco, la página habla
// de «el foco», como antes de que hubiera varios; con más, nombra el activo.

/** El foco activo: {id, nombre}. */
export function focoActivo({ doc, ui }) {
  return doc.focos.find((f) => f.id === ui.focoActivo) ?? doc.focos[0];
}

/** Cómo se nombra en las frases el foco activo: «foco» si es el único, su nombre entre comillas si hay más. */
export function nombreDelFoco(estado) {
  return estado.doc.focos.length > 1 ? `«${focoActivo(estado).nombre}»` : 'foco';
}

/** Si el entregable está marcado en el foco activo. */
export const estaEnElFoco = (estado, id) => estado.derivados.indice.porId.get(id).focos.includes(estado.ui.focoActivo);

/**
 * Cómo nombrar lo enfocado en las frases de una vista vacía: «lo que está en
 * foco» (o «en «Hoy»») con el foco puesto y algo marcado en el activo, o null.
 */
export function textoDelFoco(estado) {
  const { ui, derivados } = estado;
  return ui.focoPuesto && marcados(derivados.indice, ui.focoActivo).length > 0 ? `lo que está en ${nombreDelFoco(estado)}` : null;
}

/** La marca del foco en el botón de la fila que mete o saca del activo: sin poner (◎) o puesta (◉). */
export const MARCA_DE_FOCO = { sin: '◎', con: '◉' };

/** Qué es marcar en un foco, para los títulos. `donde`: como lo da `nombreDelFoco`. */
export const queEsEnFoco = (donde = 'foco') =>
  `Marcado para trabajar con él: con ${donde === 'foco' ? '«Foco»' : donde} puesto en la barra (Ctrl+Mayús+.), solo se ve lo marcado, lo que cuelga de ello y lo pendiente que lo bloquea.`;

/**
 * Lo marcado en el foco activo, con el foco puesto: lo que se vino a ver. Las
 * vistas lo resaltan (en Gestión, una franja del acento y el nombre en
 * negrita; en el Mapa y el Gantt, lo equivalente) para distinguirlo de lo que
 * cuelga de ello, de lo traído por dependencia y del contexto. Sin el foco
 * puesto, nada se resalta: la señal junto al nombre basta.
 */
export const estaResaltado = (estado, id) => estado.ui.focoPuesto && estaEnElFoco(estado, id);

/**
 * El número de lo marcado en el foco activo en su orden de prioridad, «#1»,
 * «#2»… (ver `ordenDelFoco`; app.js deja los números en
 * `estado.numerosDelFoco`). Solo lo dice: se marca en la fila o en el detalle,
 * y se ordena en «Prioridades…». Sin `estado` (la leyenda de la Ayuda), un
 * ejemplo que no nombra ningún foco.
 */
export function senalDeFoco(estado = null, id = null) {
  const numero = estado ? estado.numerosDelFoco.get(id) : 1;
  const donde = estado ? nombreDelFoco(estado) : 'foco';
  const titulo = `${donde === 'foco' ? 'En foco' : `En ${donde}`}: el n.º ${numero} por prioridad.`;
  return h('span', { class: 'marca en-foco', role: 'img', title: titulo, 'aria-label': titulo }, `#${numero}`);
}

/**
 * Justo antes del nombre, a su izquierda, en la fila, la tarjeta del Mapa y la
 * fila del Gantt: el número de prioridad (ver `senalDeFoco`) si está marcado
 * en el foco activo, con el foco puesto o sin él; si no, null.
 * @returns {Element|null}
 */
export const numeroDePrioridad = (estado, id) => (estaEnElFoco(estado, id) ? senalDeFoco(estado, id) : null);

/** La señal de lo que el foco trae por dependencia: de la familia de ◉ y más tenue que ella. */
export const MARCA_POR_DEPENDENCIA = '◌';

/** Cuántos nombres de lo marcado dice, como mucho, el título de esa señal; del resto, solo cuántos son. */
const NOMBRES_EN_LA_SENAL = 3;

/**
 * Detrás del nombre, en la fila, la tarjeta del Mapa y la fila del Gantt: con
 * el foco puesto, ◌ si está a la vista porque algo en foco lo espera (ver
 * `dependenciasDelFoco`), con un título que dice a qué de lo marcado bloquea.
 * Lo marcado lleva su número delante del nombre (ver `numeroDePrioridad`) y,
 * aunque bloquee a otro, no lleva ◌.
 * @returns {Element|null}
 */
export function senalDelFoco(id, estado) {
  const { derivados, filtrado } = estado;
  const { porId } = derivados.indice;
  if (estaEnElFoco(estado, id)) return null;
  const esperan = filtrado.porDependencia.get(id);
  if (!esperan) return null;
  const nombres = esperan.slice(0, NOMBRES_EN_LA_SENAL).map((otro) => `«${nombreDe(porId.get(otro))}»`);
  const resto = esperan.length - nombres.length;
  if (resto > 0) nombres.push(`${resto} más`);
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
  const titulo = `Bloquea a lo que está en ${nombreDelFoco(estado)}: ${lista}.`;
  return h('span', { class: 'marca por-dependencia', role: 'img', title: titulo, 'aria-label': titulo }, MARCA_POR_DEPENDENCIA);
}

/**
 * Con el foco puesto se actualiza pero no se reorganiza: no se crea, no se
 * mueve, no se duplica ni se elimina. Lo que se ve es una parte del árbol, y
 * para cambiar su forma conviene ver el contexto. Es la regla que siguen los
 * botones (deshabilitados, con esto de título) y las acciones de app.js.
 * @returns {string|null} por qué no se puede, o null si se puede
 */
export function motivoParaNoReorganizar({ ui }) {
  return ui.focoPuesto ? 'Con el foco puesto no se reorganiza. Quítalo (Ctrl+Mayús+.) para crear, mover o eliminar.' : null;
}

/**
 * Ctrl+. marca o desmarca el entregable de la fila (en Gestión) y
 * Ctrl+Mayús+. pone o quita el foco (en toda la página). Se mira la tecla
 * física: en un teclado español, Mayús+. da «:». Como en los demás atajos, en
 * Mac vale también Cmd.
 * @returns {'marca'|'foco'|null} null si la tecla no es ninguno de los dos
 */
export function atajoDeFoco(evento) {
  if (evento.code !== 'Period' || evento.altKey || evento.isComposing || !(evento.ctrlKey || evento.metaKey)) return null;
  return evento.shiftKey ? 'foco' : 'marca';
}

/**
 * Plegar todo o desplegar todo en Gestión y en el Gantt, que comparten el
 * plegado. `ramas`: todas las que se pueden plegar. `hayExpandido`: si hay algo
 * desplegado a la vista, y entonces toca plegar; si no, desplegar. Lo de dentro
 * de una rama plegada no se ve: basta con mirar las raíces que se ven.
 */
export function plegadoDeTodo({ derivados, filtrado, ui }) {
  const { indice } = derivados;
  const ramas = [...indice.porId.keys()].filter((id) => indice.hijos.get(id).length > 0);
  const hayExpandido = indice.hijos.get(null).some((raiz) => filtrado.visibles.has(raiz) && indice.hijos.get(raiz).length > 0 && !ui.colapsadosGestion.has(raiz));
  return { ramas, hayExpandido };
}

/**
 * Ctrl+Espacio pliega o despliega una rama y Ctrl+Mayús+Espacio, todas (en
 * Gestión y en el Gantt «Por entregable»). Como en los demás atajos, en Mac vale
 * también Cmd, aunque Cmd+Espacio suele quedárselo el sistema.
 * @returns {'rama'|'todo'|null} null si la tecla no es ninguno de los dos
 */
export function atajoDePlegado(evento) {
  if (evento.key !== ' ' || evento.altKey || evento.isComposing || !(evento.ctrlKey || evento.metaKey)) return null;
  return evento.shiftKey ? 'todo' : 'rama';
}

export const QUE_ES_PRIVADA = 'Con «Ocultar privadas» puesto, esta raíz y todo lo que cuelga de ella no se ven ni cuentan en nada.';

export const QUE_ES_SEPARADOR = 'Una barra entre esta raíz y la siguiente, para agrupar raíces a la vista. No cuenta en nada.';

/** Nombres de los ancestros, de la raíz hacia abajo. */
export function rutaDe(indice, id) {
  return ancestros(indice, id)
    .reverse()
    .map((ancestro) => nombreDe(indice.porId.get(ancestro)));
}

/** El ancestro más cercano que tiene asignada la criticidad que este entregable hereda. */
export function origenDeCriticidad(indice, id, valor) {
  return ancestros(indice, id).find((ancestro) => indice.porId.get(ancestro).criticidad === valor) ?? null;
}

/** Clases que distinguen la criticidad propia (relleno) de la heredada (borde discontinuo). */
export function clasesDeCriticidad(criticidad) {
  return [`crit-${criticidad.valor ?? 'nula'}`, criticidad.origen ?? 'sin-origen'];
}

export function textoDeCriticidad(criticidad) {
  if (!criticidad.valor) return 'Sin definir';
  return criticidad.origen === 'heredada' ? `↳ ${ETIQUETAS[criticidad.valor]}` : ETIQUETAS[criticidad.valor];
}

export function tituloDeCriticidad(criticidad) {
  if (!criticidad.valor) return 'Criticidad sin definir';
  return `Criticidad ${ETIQUETAS[criticidad.valor]}, ${criticidad.origen}`;
}

/** Pastilla de solo lectura. */
export function pastillaDeCriticidad(criticidad) {
  return h(
    'span',
    { class: ['pastilla', ...clasesDeCriticidad(criticidad)], title: tituloDeCriticidad(criticidad) },
    textoDeCriticidad(criticidad),
  );
}

export function chipDeUrgencia(urgencia) {
  if (!urgencia) return null;
  return h('span', { class: ['chip', `urg-${urgencia}`], title: `Urgencia ${ETIQUETAS[urgencia]}` }, `Urg. ${ETIQUETAS[urgencia].toLowerCase()}`);
}

/** Lo que se dice en corto de un plazo que pide atención. Los demás estados no llevan aviso. */
const AVISO_DE_PLAZO = { vencida: 'ya pasó', 'no-llega': 'no llega', justo: 'justo' };

/** "Llega justo: necesita 3 d y quedan 3,5 d hábiles." `plazo` es uno de los de `plazosDe`. */
export function textoDePlazo(plazo) {
  if (plazo.estado === 'vencida') return 'Ya pasó.';
  const necesita = `necesita ${plazo.esMinimo ? 'al menos ' : ''}${formatoDias(plazo.necesita)}`;
  const veredicto = { 'no-llega': 'No llega', 'por-definir': 'No se sabe si llega', justo: 'Llega justo', llega: 'Llega' }[plazo.estado];
  return [
    `${veredicto}: ${necesita} y quedan ${formatoDias(plazo.habiles)} hábiles.`,
    plazo.esMinimo && 'Le faltan hojas por definir.',
    plazo.porEspera && 'Cuenta lo que tiene que esperar.',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * Lo que se muestra de la fecha tentativa de un entregable, o null si no tiene.
 * `plazo` es el suyo en `plazosDe` (no lo hay si no está pendiente) y `ahora`,
 * un momento de `momentoLocal`.
 * @returns {{corta: string, larga: string, aviso: string|null, estado: string|null, plazo: string|null, titulo: string}|null}
 * `corta`: "15 dic 2pm". `larga`: "martes 15 de diciembre de 2026, 2pm".
 * `aviso`: "ya pasó", "no llega" o "justo" si el plazo pide atención, y
 * `estado`, el del plazo en ese caso. `plazo`: el plazo explicado en una frase.
 */
export function fechaQueMostrar(entregable, plazo, ahora) {
  const fecha = entregable.fechaTentativa;
  if (!fecha) return null;
  const larga = formatoFechaLargo(fecha);
  const aviso = AVISO_DE_PLAZO[plazo?.estado] ?? null;
  const explicado = plazo ? textoDePlazo(plazo) : null;
  return {
    corta: formatoFecha(fecha, Number(ahora.slice(0, 4))),
    larga,
    aviso,
    estado: aviso ? plazo.estado : null,
    plazo: explicado,
    titulo: `Fecha tentativa: ${larga}.${explicado ? ` ${explicado}` : ''}`,
  };
}

/**
 * La fecha tentativa en una línea de texto, con su aviso si el plazo pide
 * atención: "15 dic 2pm · no llega". `fecha` es lo que da `fechaQueMostrar`.
 * Va en dos piezas para que, sin sitio, el aviso baje a otra línea en vez de cortarse.
 */
export function lineaDeFecha(fecha) {
  return h('span', { class: ['fecha-de-fila', fecha.estado], title: fecha.titulo }, h('span', fecha.corta), fecha.aviso && h('span', ` · ${fecha.aviso}`));
}

/** La fecha tentativa en una marca corta, resaltada si el plazo pide atención. */
export function chipDeFecha(entregable, plazo, ahora) {
  const fecha = fechaQueMostrar(entregable, plazo, ahora);
  return fecha && h('span', { class: ['marca', 'fecha', fecha.estado], title: fecha.titulo }, fecha.corta);
}

/**
 * Lo escrito en un campo de días: `{dias}`, con un número mayor o igual a 0 o
 * con null si el campo está vacío. Si lo escrito no vale, avisa, devuelve el
 * campo a `anterior` y da null.
 */
export function diasEscritos(campo, anterior, acciones) {
  const texto = campo.value.trim();
  if (campo.validity.badInput || (texto !== '' && !(Number(texto) >= 0))) {
    acciones.avisar('Los días deben ser un número mayor o igual a 0.');
    campo.value = anterior ?? '';
    return null;
  }
  return { dias: texto === '' ? null : Number(texto) };
}

/** "hoy", "ayer", "hace 3 días" o "sin revisar": cuándo se puso al día lo que le falta a una hoja. */
export function textoDeRevision(revisadoEl, ahora) {
  if (!revisadoEl) return 'sin revisar';
  const dias = diasDeCalendarioEntre(revisadoEl, ahora);
  if (dias <= 0) return 'hoy';
  return dias === 1 ? 'ayer' : `hace ${dias} días`;
}

/** "dura 4 d" o "dura al menos 4 d": la duración de una rama cuando no es la suma de su esfuerzo; si lo es, null. */
export function duracionQueMostrar(info) {
  if (info.esHoja || !info.pendiente || info.duracion.dias === info.suma.confirmados) return null;
  const esMinimo = info.suma.noDefinidas > 0 || info.suma.incompletas > 0;
  return `dura ${esMinimo ? 'al menos ' : ''}${formatoDias(info.duracion.dias)}`;
}

/** "Ana está en 2 paralelizables: Maqueta, Textos." Un solape de `solapesDePersonas`, en una frase. */
export function textoDeSolape(solape, nombres, indice) {
  const trabajos = solape.entregables.map((id) => nombreDe(indice.porId.get(id))).join(', ');
  return `${nombres.get(solape.persona) ?? solape.persona} está en ${solape.entregables.length} paralelizables: ${trabajos}.`;
}

/**
 * La nota con su formato: párrafos, negrita y viñetas (ver lib/notas.js). Se
 * arma nodo a nodo, así que el texto de la nota nunca se interpreta como HTML.
 */
export function notaConFormato(nota) {
  const texto = (partes) => partes.map((parte) => (parte.negrita ? h('strong', parte.texto) : parte.texto));
  const lista = (items) => h('ul', items.map((item) => h('li', texto(item.partes), item.hijos.length > 0 && lista(item.hijos))));
  return h(
    'div',
    { class: 'nota-formato' },
    bloquesDeNota(nota).map((bloque) =>
      bloque.tipo === 'lista' ? lista(bloque.items) : h('p', bloque.lineas.map((linea, lugar) => [lugar > 0 && h('br'), texto(linea)])),
    ),
  );
}

/** El principio de la nota, sin formato, para un texto emergente. */
export function resumenDeNota(nota, maximo = 300) {
  const plano = textoPlanoDeNota(nota);
  return plano.length > maximo ? `${plano.slice(0, maximo).trimEnd()}…` : plano;
}

/** "13 d + 1 no definida": la suma de una rama en poco espacio. */
export function sumaCorta(suma) {
  const dias = formatoDias(suma.confirmados);
  if (suma.noDefinidas === 0) return dias;
  return `${dias} + ${suma.noDefinidas} no ${suma.noDefinidas === 1 ? 'definida' : 'definidas'}`;
}

/**
 * El camino hasta terminar un entregable (ver `caminoHasta`), solo cuando dice
 * algo que su fila no dice ya: hace falta algo de fuera de él o hay hojas que
 * se esperan unas a otras. Si no, null.
 */
export function caminoQueMostrar(derivados, id) {
  if (!derivados.porId.get(id).pendiente) return null;
  const camino = caminoHasta(derivados, id);
  return camino.todo.ajenas > 0 || camino.cadena.pasos.length > 1 ? camino : null;
}

const plural = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;

/** "13 d en 4 hojas, 1 sin estimar, 1 rama con el desglose incompleto". */
export function textoDeTodo(todo) {
  return [
    `${formatoDias(todo.dias)} en ${plural(todo.hojas, 'hoja', 'hojas')}`,
    todo.sinEstimar > 0 && `${todo.sinEstimar} sin estimar`,
    todo.incompletas > 0 && `${plural(todo.incompletas, 'rama', 'ramas')} con el desglose incompleto`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** "9 d en 2 pasos, 1 sin estimar". */
export function textoDeCadena(cadena) {
  const pasos = `${formatoDias(cadena.dias)} en ${plural(cadena.pasos.length, 'paso', 'pasos')}`;
  return cadena.sinEstimar > 0 ? `${pasos}, ${cadena.sinEstimar} sin estimar` : pasos;
}

/** "Asignadas: Ana, Luis. En lo que cuelga: Marta." `personas` es el `personas` de los datos derivados; `nombres`, id → nombre. */
export function textoDePersonas(personas, nombres) {
  const lista = (ids) => ids.map((id) => nombres.get(id) ?? id).join(', ');
  return [
    personas.propias.length > 0 && `Asignadas: ${lista(personas.propias)}.`,
    personas.deAbajo.length > 0 && `En lo que cuelga: ${lista(personas.deAbajo)}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** "AM" para «Ana María», "Lu" para «Luis». */
export function inicialesDe(nombre) {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return '?';
  if (palabras.length === 1) return palabras[0].slice(0, 1).toUpperCase() + palabras[0].slice(1, 2).toLowerCase();
  return (palabras[0][0] + palabras[1][0]).toUpperCase();
}

/** Como `chipsDePersonas`, en poco espacio: un círculo con las iniciales por persona y "+2" si no caben todas. */
export function inicialesDePersonas(personas, nombres, maximo = 3) {
  const todas = [...personas.propias.map((id) => [id, null]), ...personas.deAbajo.map((id) => [id, 'de-abajo'])];
  if (todas.length === 0) return null;
  const visibles = todas.length > maximo ? todas.slice(0, maximo - 1) : todas;
  return h(
    'span',
    { class: 'personas-iniciales', title: textoDePersonas(personas, nombres) },
    visibles.map(([id, clase]) => h('span', { class: ['inicial', clase] }, inicialesDe(nombres.get(id) ?? id))),
    todas.length > visibles.length && h('span', { class: 'inicial resto' }, `+${todas.length - visibles.length}`),
  );
}

/** Las personas de un entregable: con borde continuo las asignadas a él; discontinuo, las que solo están en lo que cuelga. */
export function chipsDePersonas(personas, nombres) {
  if (personas.propias.length + personas.deAbajo.length === 0) return null;
  const chip = (id, clase) => h('span', { class: ['persona', clase] }, nombres.get(id) ?? id);
  return h(
    'span',
    { class: 'personas-chips', title: textoDePersonas(personas, nombres) },
    personas.propias.map((id) => chip(id)),
    personas.deAbajo.map((id) => chip(id, 'de-abajo')),
  );
}
