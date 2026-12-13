// Filtros y búsqueda de la vista. Módulo puro.

import { ancestros, descendientes } from './arbol.js';
import { pesoNivel } from './reglas.js';
import { normalizarTexto } from './texto.js';

export const FILTROS = ['todos', 'alta', 'por-definir', 'para-empezar'];

/** "Por definir": una hoja pendiente sin estimado o una rama pendiente con el desglose incompleto. */
export function estaPorDefinir(entregable, info) {
  if (!info.pendiente) return false;
  return info.esHoja ? entregable.dias === null : entregable.desgloseIncompleto;
}

/** "Para empezar": una hoja pendiente que no espera a nada, ni ella ni sus ancestros. */
export function estaParaEmpezar(info) {
  return info.esHoja && info.pendiente && !info.bloqueado;
}

/** Palabras de la búsqueda. Un nombre coincide si las contiene todas, en cualquier orden. */
const palabrasDe = (busqueda) => normalizarTexto(busqueda).split(/\s+/).filter(Boolean);

/**
 * Si hay un filtro, una búsqueda o una persona puestos. Mientras los haya, las
 * vistas muestran todo lo que coincide, sin plegar. El foco no cuenta: deja
 * ver árboles enteros, que se siguen plegando como siempre.
 */
export function hayFiltro({ filtro = 'todos', busqueda = '', persona = '' } = {}) {
  return filtro !== 'todos' || palabrasDe(busqueda).length > 0 || persona !== '';
}

function coincide(entregable, info, { filtro, palabras, persona }) {
  // Las personas no se heredan: cuenta solo quien está asignado al propio entregable.
  if (persona !== '' && !entregable.asignados.includes(persona)) return false;
  if (filtro === 'alta' && info.criticidad.valor !== 'alta') return false;
  if (filtro === 'por-definir' && !estaPorDefinir(entregable, info)) return false;
  if (filtro === 'para-empezar' && !estaParaEmpezar(info)) return false;
  if (palabras.length === 0) return true;
  const nombre = normalizarTexto(entregable.nombre);
  return palabras.every((palabra) => nombre.includes(palabra));
}

/**
 * El filtro, la búsqueda, la persona y el foco se suman: un entregable tiene que cumplirlos todos.
 * `persona` es el id de una persona, o '' para no filtrar por persona.
 * `soloPendientes` deja fuera lo hecho y lo despriorizado.
 * `foco` es una lista de ids de entregables, vacía para ver todo: deja solo
 * esos entregables y lo que cuelga de ellos (ver `idsDelFoco`).
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @returns {{visibles: Set<string>, coincidencias: Set<string>}}
 * `coincidencias` cumplen todo lo pedido; `visibles` suma a sus ancestros,
 * que se muestran solo para dar contexto.
 */
export function filtrar(derivados, { filtro = 'todos', soloPendientes = false, busqueda = '', persona = '', foco = [] } = {}) {
  const { indice, porId } = derivados;
  const palabras = palabrasDe(busqueda);
  const delFoco = idsDelFoco(indice, foco);
  const coincidencias = new Set();
  const visibles = new Set();
  for (const [id, info] of porId) {
    if (delFoco && !delFoco.has(id)) continue;
    if (soloPendientes && !info.pendiente) continue;
    if (!coincide(indice.porId.get(id), info, { filtro, palabras, persona })) continue;
    coincidencias.add(id);
    visibles.add(id);
    for (const ancestro of ancestros(indice, id)) visibles.add(ancestro);
  }
  return { visibles, coincidencias };
}

// ---------------------------------------------------------------------------
// Foco
// ---------------------------------------------------------------------------
//
// Enfocarse es mirar solo unos entregables y todo lo que cuelga de ellos, como
// si lo demás no estuviera. Es un filtro más: solo esconde. Las cuentas (sumas,
// duración, plazos, el programa del Gantt, el resumen) se siguen haciendo con
// todo el documento a la vista, así que lo enfocado dice lo mismo que sin foco.
// El foco es una lista de ids sin orden que importe; vacía, se ve todo. La
// regla vale para cualquier entregable; la página, de momento, solo ofrece raíces.

/**
 * Los ids del foco: los entregables enfocados y todo lo que cuelga de ellos.
 * Los que no están en el índice no cuentan, y null si no queda ninguno (o no
 * hay foco): un foco que ya no existe no esconde nada (quitarlo es cosa de `ajustarFoco`).
 *
 * @param {ReturnType<import('./arbol.js').indexar>} indice
 * @param {Iterable<string>|null} foco
 * @returns {Set<string>|null}
 */
export function idsDelFoco(indice, foco) {
  const enfocados = [...(foco ?? [])].filter((id) => indice.porId.has(id));
  if (enfocados.length === 0) return null;
  return new Set(enfocados.flatMap((id) => [id, ...descendientes(indice, id)]));
}

/**
 * El foco puesto al día tras un cambio, para que nadie se quede mirando una
 * pantalla en la que no está lo que acaba de tocar:
 *
 * - Sale lo enfocado que ya no está en el documento a la vista (se eliminó, o
 *   quedó oculto con «Ocultar privadas») o, con `soloRaices`, que ya no es una
 *   raíz. Solo eso: lo demás sigue enfocado. Si no queda nada, se ve todo.
 * - Si `seleccion` queda fuera (una raíz nueva, algo que se movió a otra raíz,
 *   lo que vuelve al deshacer, un enlace a otro entregable…), entra su raíz:
 *   sumar una a las que se miran sorprende menos que dejar de mirarlas todas.
 *
 * Sin foco no cambia nada.
 *
 * @param {ReturnType<import('./arbol.js').indexar>} indice el del documento a la vista
 * @param {Iterable<string>|null} foco
 * @param {{seleccion?: string|null, soloRaices?: boolean}} [opciones]
 * `seleccion`: lo seleccionado o lo que hay que mostrar, o null; si no está en
 * el índice, no cuenta. `soloRaices`: mientras la página solo ofrezca enfocar
 * raíces, lo enfocado que deja de ser raíz tampoco vale.
 * @returns {{foco: string[], quitados: string[], sumado: string|null}}
 * `foco`: sin repetidos, en el orden en que venía y con lo sumado al final.
 * `quitados`: lo que salió. `sumado`: la raíz que entró, o null.
 */
export function ajustarFoco(indice, foco, { seleccion = null, soloRaices = false } = {}) {
  const antes = [...new Set(foco ?? [])];
  const vale = (id) => indice.porId.has(id) && (!soloRaices || indice.porId.get(id).padre === null);
  const queda = antes.filter(vale);
  const quitados = antes.filter((id) => !vale(id));
  if (queda.length === 0 || seleccion === null || !indice.porId.has(seleccion)) return { foco: queda, quitados, sumado: null };
  const camino = [seleccion, ...ancestros(indice, seleccion)];
  if (camino.some((id) => queda.includes(id))) return { foco: queda, quitados, sumado: null };
  const raiz = camino.at(-1);
  return { foco: [...queda, raiz], quitados, sumado: raiz };
}

/**
 * Orden de la lista "Para empezar": primero lo más urgente, después lo más
 * crítico y, a igualdad, el orden del árbol.
 *
 * La urgencia no se hereda, así que cuenta solo la propia: una hoja sin
 * urgencia va después de las que tienen alguna. La criticidad es la efectiva.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {Iterable<string>} ids
 * @returns {string[]}
 */
export function ordenarParaEmpezar(derivados, ids) {
  const { indice, porId } = derivados;
  const lugarEnElArbol = new Map([...porId.keys()].map((id, lugar) => [id, lugar]));
  const urgencia = (id) => pesoNivel(indice.porId.get(id).urgencia);
  const criticidad = (id) => pesoNivel(porId.get(id).criticidad.valor);
  return [...ids].sort(
    (a, b) => urgencia(b) - urgencia(a) || criticidad(b) - criticidad(a) || lugarEnElArbol.get(a) - lugarEnElArbol.get(b),
  );
}
