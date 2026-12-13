// Estructura del árbol sobre una lista plana: índice, validación y cambios.
// Módulo puro: ninguna función modifica lo que recibe; los cambios devuelven
// una lista nueva y lanzan Error (con mensaje para mostrar) si no se pueden hacer.

import { erroresDeRango, normalizarRangos } from './calendario.js';
import { esDia, esFechaTentativa, esMomento } from './fechas.js';
import { FOCO_INICIAL, alinearOrdenes, focosAlLeer, sinEnFoco } from './focos.js';
import { TAMANOS, esNivel, esTamano } from './reglas.js';
import { esColor } from './tags.js';

export const VERSION = 1;

/** Un documento nuevo trae un foco, «Foco», sin nada marcado: siempre hay al menos uno (ver focos.js). */
export function documentoVacio() {
  return { version: VERSION, revision: 0, personas: [], tags: [], focos: [{ ...FOCO_INICIAL, orden: [] }], feriados: [], entregables: [], repasos: [], fotoDeRepaso: null };
}

const POR_DEFECTO = {
  padre: null,
  nombre: '',
  criticidad: null,
  urgencia: null,
  dias: null,
  estimacionInicial: null,
  revisadoEl: null,
  paralelizable: false,
  fechaTentativa: null,
  inicio: null,
  tamano: null,
  desgloseIncompleto: false,
  hecho: false,
  despriorizado: false,
  privado: false,
  separador: false,
  nota: '',
  dependeDe: [],
  asignados: [],
  tag: null,
  focos: [],
};

const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Rellena los campos opcionales que falten y fija el orden de las claves. */
export function completar(datos) {
  const e = { id: datos.id, ...POR_DEFECTO, ...datos };
  e.dependeDe = Array.isArray(e.dependeDe) ? [...e.dependeDe] : e.dependeDe;
  e.asignados = Array.isArray(e.asignados) ? [...e.asignados] : e.asignados;
  e.focos = Array.isArray(e.focos) ? [...e.focos] : e.focos;
  return e;
}

/**
 * Un separador fuera de una raíz se quita al leer, en vez de dar el archivo
 * por inválido. Una versión anterior a los separadores no sabe quitarlo al
 * colgar la raíz de otro entregable, y un adorno no puede dejar el archivo sin abrir.
 */
function sinSeparadorFueraDeRaiz(e) {
  return e.separador === true && e.padre !== null ? { ...e, separador: false } : e;
}

/** Una persona con sus días libres completados y en orden (ver `normalizarRangos`). Sin la lista, no tiene ninguno. */
function completarPersona(p) {
  return esObjeto(p) ? { ...p, libres: normalizarRangos(p.libres ?? []) } : p;
}

/**
 * Acepta un documento escrito a mano con campos opcionales omitidos. Un
 * documento de antes de los feriados y los días libres los recibe vacíos; uno
 * sin focos, el foco inicial, y lo que traía marcado con el `enFoco` de antes
 * pasa a ese primer foco (ver `sinEnFoco`). El orden de prioridad de cada foco
 * se pone al día con lo marcado en él (ver `alinearOrdenes`): uno de antes del
 * orden lo recibe en el orden del árbol.
 */
export function normalizar(doc) {
  if (!esObjeto(doc) || !Array.isArray(doc.entregables)) return doc;
  const personas = doc.personas ?? [];
  const focos = focosAlLeer(doc.focos);
  const primero = Array.isArray(focos) && esObjeto(focos[0]) ? focos[0].id : null;
  return alinearOrdenes({
    ...doc,
    version: doc.version ?? VERSION,
    revision: doc.revision ?? 0,
    personas: Array.isArray(personas) ? personas.map(completarPersona) : personas,
    tags: doc.tags ?? [],
    focos,
    feriados: normalizarRangos(doc.feriados ?? []),
    entregables: doc.entregables.map((e) => (esObjeto(e) ? sinSeparadorFueraDeRaiz(completar(sinEnFoco(e, primero))) : e)),
    repasos: doc.repasos ?? [],
    fotoDeRepaso: doc.fotoDeRepaso ?? null,
  });
}

// ---------------------------------------------------------------------------
// Índice y recorridos
// ---------------------------------------------------------------------------

/**
 * @returns {{porId: Map<string, object>, hijos: Map<string|null, string[]>}}
 * `hijos.get(null)` son las raíces. El orden entre hermanos es el de la lista.
 */
export function indexar(lista) {
  const porId = new Map(lista.map((e) => [e.id, e]));
  const hijos = new Map([[null, []]]);
  for (const e of lista) hijos.set(e.id, []);
  for (const e of lista) hijos.get(e.padre).push(e.id);
  return { porId, hijos };
}

export const esHoja = (indice, id) => indice.hijos.get(id).length === 0;

/** Del padre hacia la raíz. */
export function ancestros(indice, id) {
  const camino = [];
  let actual = indice.porId.get(id).padre;
  while (actual !== null) {
    camino.push(actual);
    actual = indice.porId.get(actual).padre;
  }
  return camino;
}

/**
 * Nombres de los ancestros, de la raíz hacia abajo: la ruta de la que cuelga
 * un entregable. Uno sin nombre sale como «(sin nombre)», como en la página.
 * Con el índice del documento a la vista no nombra nada oculto.
 */
export function rutaDe(indice, id) {
  return ancestros(indice, id)
    .reverse()
    .map((ancestro) => indice.porId.get(ancestro).nombre.trim() || '(sin nombre)');
}

/** Todos los que cuelgan de `id`, en profundidad, sin incluirlo. */
export function descendientes(indice, id) {
  const salida = [];
  const bajar = (actual) => {
    for (const hijo of indice.hijos.get(actual)) {
      salida.push(hijo);
      bajar(hijo);
    }
  };
  bajar(id);
  return salida;
}

/** Orden canónico de la lista: en profundidad, como se lee un esquema. */
export function ordenar(lista) {
  const indice = indexar(lista);
  return descendientes(indice, null).map((id) => indice.porId.get(id));
}

// ---------------------------------------------------------------------------
// Validación
// ---------------------------------------------------------------------------

const esDias = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const esNumero = (v) => typeof v === 'number' && Number.isFinite(v);

function erroresDeCampos(e) {
  const errores = [];
  if (typeof e.nombre !== 'string') errores.push('«nombre» debe ser un texto.');
  if (e.padre !== null && typeof e.padre !== 'string') errores.push('«padre» debe ser un id o null.');
  if (e.criticidad !== null && !esNivel(e.criticidad)) errores.push('«criticidad» debe ser alta, media, baja o null.');
  if (e.urgencia !== null && !esNivel(e.urgencia)) errores.push('«urgencia» debe ser alta, media, baja o null.');
  if (e.dias !== null && !esDias(e.dias)) errores.push('«dias» debe ser un número mayor o igual a 0, o null.');
  if (e.estimacionInicial !== null && !esDias(e.estimacionInicial)) {
    errores.push('«estimacionInicial» debe ser un número mayor o igual a 0, o null.');
  }
  if (e.revisadoEl !== null && !esMomento(e.revisadoEl)) errores.push('«revisadoEl» debe ser un momento como "2026-12-15T16:40", o null.');
  if (typeof e.paralelizable !== 'boolean') errores.push('«paralelizable» debe ser true o false.');
  if (e.fechaTentativa !== null && !esFechaTentativa(e.fechaTentativa)) {
    errores.push('«fechaTentativa» debe ser una fecha como "2026-12-15T14:00", a las 09:00, las 14:00 o las 18:00, o null.');
  }
  if (e.inicio !== null && !esDia(e.inicio)) errores.push('«inicio» debe ser un día como "2026-12-15", o null.');
  if (e.tamano !== null && !esTamano(e.tamano)) errores.push(`«tamano» debe ser ${Object.keys(TAMANOS).join(', ')} o null.`);
  if (typeof e.desgloseIncompleto !== 'boolean') errores.push('«desgloseIncompleto» debe ser true o false.');
  if (typeof e.hecho !== 'boolean') errores.push('«hecho» debe ser true o false.');
  if (typeof e.despriorizado !== 'boolean') errores.push('«despriorizado» debe ser true o false.');
  if (typeof e.privado !== 'boolean') errores.push('«privado» debe ser true o false.');
  else if (e.privado && e.padre !== null) errores.push('«privado» solo puede ser true en una raíz: la marca cubre todo lo que cuelga de ella.');
  if (typeof e.separador !== 'boolean') errores.push('«separador» debe ser true o false.');
  else if (e.separador && e.padre !== null) errores.push('«separador» solo puede ser true en una raíz: es la barra que la separa de la raíz siguiente.');
  if (typeof e.nota !== 'string') errores.push('«nota» debe ser un texto.');
  if (!Array.isArray(e.dependeDe) || e.dependeDe.some((d) => typeof d !== 'string')) {
    errores.push('«dependeDe» debe ser una lista de ids.');
  } else if (new Set(e.dependeDe).size !== e.dependeDe.length) {
    errores.push('«dependeDe» tiene ids repetidos.');
  }
  if (!Array.isArray(e.asignados) || e.asignados.some((a) => typeof a !== 'string')) {
    errores.push('«asignados» debe ser una lista de ids de personas.');
  } else if (new Set(e.asignados).size !== e.asignados.length) {
    errores.push('«asignados» tiene ids repetidos.');
  }
  if (e.tag !== null && (typeof e.tag !== 'string' || e.tag === '')) errores.push('«tag» debe ser el id de un tag o null.');
  if (!Array.isArray(e.focos) || e.focos.some((f) => typeof f !== 'string')) {
    errores.push('«focos» debe ser una lista de ids de focos.');
  } else if (new Set(e.focos).size !== e.focos.length) {
    errores.push('«focos» tiene ids repetidos.');
  }
  return errores;
}

/**
 * Errores de las dependencias ("X depende de Y" = Y bloquea a X).
 *
 * Un entregable no puede depender de sí mismo, de un ancestro ni de un
 * descendiente. Tampoco puede haber un bloqueo circular, contando que una rama
 * necesita a sus hijos para terminar y que un hijo hereda los bloqueos de sus
 * ancestros.
 */
export function erroresDeDependencias(indice) {
  const { porId, hijos } = indice;
  const nombre = (id) => `«${porId.get(id).nombre || id}»`;
  const errores = [];

  for (const e of porId.values()) {
    const arriba = new Set(ancestros(indice, e.id));
    const abajo = new Set(descendientes(indice, e.id));
    for (const d of e.dependeDe) {
      if (d === e.id) errores.push(`${nombre(e.id)} no puede depender de sí mismo.`);
      else if (arriba.has(d)) errores.push(`${nombre(e.id)} no puede depender de ${nombre(d)}, que es su ancestro.`);
      else if (abajo.has(d)) errores.push(`${nombre(e.id)} no puede depender de ${nombre(d)}, que es su descendiente.`);
    }
  }
  if (errores.length) return errores;

  // "Necesita a": dependencias propias, las heredadas de sus ancestros y sus hijos.
  const necesita = new Map();
  const bajar = (id, heredadas) => {
    const deps = [...new Set([...heredadas, ...porId.get(id).dependeDe])];
    necesita.set(id, [...deps, ...hijos.get(id)]);
    for (const hijo of hijos.get(id)) bajar(hijo, deps);
  };
  for (const raiz of hijos.get(null)) bajar(raiz, []);

  const EN_CURSO = 1;
  const LISTO = 2;
  const estado = new Map();
  const pila = [];
  const visitar = (id) => {
    estado.set(id, EN_CURSO);
    pila.push(id);
    for (const siguiente of necesita.get(id)) {
      if (estado.get(siguiente) === EN_CURSO) return [...pila.slice(pila.indexOf(siguiente)), siguiente];
      if (!estado.has(siguiente)) {
        const ciclo = visitar(siguiente);
        if (ciclo) return ciclo;
      }
    }
    pila.pop();
    estado.set(id, LISTO);
    return null;
  };
  for (const id of porId.keys()) {
    if (estado.has(id)) continue;
    const ciclo = visitar(id);
    if (ciclo) {
      errores.push(`Bloqueo circular: ${ciclo.map(nombre).join(' → ')}.`);
      break;
    }
  }
  return errores;
}

/**
 * Errores del historial de repasos y de la foto del último (ver repaso.js).
 * Un documento escrito antes de que hubiera repasos no los trae: vale como sin repasos.
 */
function erroresDeRepasos(doc) {
  const errores = [];
  const repasos = doc.repasos ?? [];
  if (!Array.isArray(repasos)) {
    errores.push('«repasos» debe ser una lista.');
  } else {
    repasos.forEach((repaso, i) => {
      const donde = `Repaso n.º ${i + 1}`;
      if (!esObjeto(repaso)) {
        errores.push(`${donde}: debe ser un objeto.`);
        return;
      }
      if (!esMomento(repaso.fecha)) errores.push(`${donde}: «fecha» debe ser un momento como "2026-12-15T16:40".`);
      for (const campo of ['faltan', 'hechos', 'despriorizados']) {
        if (!esDias(repaso[campo])) errores.push(`${donde}: «${campo}» debe ser un número mayor o igual a 0.`);
      }
      if (!Number.isInteger(repaso.sinDefinir) || repaso.sinDefinir < 0) errores.push(`${donde}: «sinDefinir» debe ser un entero mayor o igual a 0.`);
      for (const campo of ['avance', 'reestimacion', 'alcance']) {
        if (repaso[campo] !== null && !esNumero(repaso[campo])) errores.push(`${donde}: «${campo}» debe ser un número o null.`);
      }
    });
  }
  const foto = doc.fotoDeRepaso ?? null;
  if (foto !== null) {
    if (!esObjeto(foto) || !esMomento(foto.fecha) || !esObjeto(foto.hojas)) {
      errores.push('«fotoDeRepaso» debe ser null o un objeto con «fecha» y «hojas».');
    } else if (Object.values(foto.hojas).some((dias) => dias !== null && !esDias(dias))) {
      errores.push('«fotoDeRepaso.hojas» debe tener, por cada hoja, un número mayor o igual a 0 o null.');
    }
  }
  return errores;
}

/**
 * Errores de una lista de rangos (feriados o días libres, ver calendario.js).
 * El orden no se exige: `normalizar` ya los ordena al leer.
 * @param {string} lista cómo se nombra la lista: "«feriados»"
 * @param {string} cada cómo se nombra cada uno: "Feriado" → "Feriado n.º 2: …"
 */
function erroresDeRangos(rangos, lista, cada) {
  if (!Array.isArray(rangos)) return [`${lista} debe ser una lista.`];
  return rangos.flatMap((rango, i) => erroresDeRango(rango).map((error) => `${cada} n.º ${i + 1}: ${error}`));
}

/** @returns {string[]} lista de errores; vacía si el documento es válido. */
export function validar(doc) {
  if (!esObjeto(doc)) return ['El documento debe ser un objeto JSON.'];
  const errores = [];
  if (doc.version !== VERSION) {
    errores.push(`Versión no soportada: ${JSON.stringify(doc.version)} (se esperaba ${VERSION}).`);
  }
  if (!Number.isInteger(doc.revision) || doc.revision < 0) {
    errores.push('«revision» debe ser un entero mayor o igual a 0.');
  }
  // Un documento escrito antes de que hubiera personas no trae la lista: vale como vacía.
  const personas = doc.personas ?? [];
  const idsDePersonas = new Set();
  if (!Array.isArray(personas)) {
    errores.push('«personas» debe ser una lista.');
  } else {
    personas.forEach((p, i) => {
      if (!esObjeto(p)) {
        errores.push(`Persona n.º ${i + 1}: debe ser un objeto.`);
        return;
      }
      const donde = typeof p.id === 'string' && p.id ? `Persona «${p.id}»` : `Persona n.º ${i + 1}`;
      if (typeof p.id !== 'string' || p.id === '') errores.push(`${donde}: «id» debe ser un texto no vacío.`);
      else if (idsDePersonas.has(p.id)) errores.push(`${donde}: el id está repetido.`);
      else idsDePersonas.add(p.id);
      if (typeof p.nombre !== 'string' || p.nombre.trim() === '') errores.push(`${donde}: «nombre» debe ser un texto no vacío.`);
      errores.push(...erroresDeRangos(p.libres ?? [], `${donde}: «libres»`, `${donde}, día libre`));
    });
  }
  // Un documento escrito antes de que hubiera feriados no trae la lista: vale como vacía.
  errores.push(...erroresDeRangos(doc.feriados ?? [], '«feriados»', 'Feriado'));
  // Lo mismo con los tags.
  const tags = doc.tags ?? [];
  const idsDeTags = new Set();
  if (!Array.isArray(tags)) {
    errores.push('«tags» debe ser una lista.');
  } else {
    tags.forEach((tag, i) => {
      if (!esObjeto(tag)) {
        errores.push(`Tag n.º ${i + 1}: debe ser un objeto.`);
        return;
      }
      const donde = typeof tag.id === 'string' && tag.id ? `Tag «${tag.id}»` : `Tag n.º ${i + 1}`;
      if (typeof tag.id !== 'string' || tag.id === '') errores.push(`${donde}: «id» debe ser un texto no vacío.`);
      else if (idsDeTags.has(tag.id)) errores.push(`${donde}: el id está repetido.`);
      else idsDeTags.add(tag.id);
      if (typeof tag.nombre !== 'string' || tag.nombre.trim() === '') errores.push(`${donde}: «nombre» debe ser un texto no vacío.`);
      if (!esColor(tag.color)) errores.push(`${donde}: «color» debe ser un color como "#3b82f6".`);
    });
  }
  // Sin la lista vale como la del foco inicial, como al leer; vacía no: siempre hay un foco.
  const focos = doc.focos ?? [FOCO_INICIAL];
  const idsDeFocos = new Set();
  if (!Array.isArray(focos) || focos.length === 0) {
    errores.push('«focos» debe ser una lista con al menos un foco.');
  } else {
    focos.forEach((foco, i) => {
      if (!esObjeto(foco)) {
        errores.push(`Foco n.º ${i + 1}: debe ser un objeto.`);
        return;
      }
      const donde = typeof foco.id === 'string' && foco.id ? `Foco «${foco.id}»` : `Foco n.º ${i + 1}`;
      if (typeof foco.id !== 'string' || foco.id === '') errores.push(`${donde}: «id» debe ser un texto no vacío.`);
      else if (idsDeFocos.has(foco.id)) errores.push(`${donde}: el id está repetido.`);
      else idsDeFocos.add(foco.id);
      if (typeof foco.nombre !== 'string' || foco.nombre.trim() === '') errores.push(`${donde}: «nombre» debe ser un texto no vacío.`);
    });
  }
  errores.push(...erroresDeRepasos(doc));
  if (!Array.isArray(doc.entregables)) {
    errores.push('«entregables» debe ser una lista.');
    return errores;
  }

  const ids = new Set();
  doc.entregables.forEach((e, i) => {
    if (!esObjeto(e)) {
      errores.push(`Entregable n.º ${i + 1}: debe ser un objeto.`);
      return;
    }
    const donde = typeof e.id === 'string' && e.id ? `Entregable «${e.id}»` : `Entregable n.º ${i + 1}`;
    if (typeof e.id !== 'string' || e.id === '') errores.push(`${donde}: «id» debe ser un texto no vacío.`);
    else if (ids.has(e.id)) errores.push(`${donde}: el id está repetido.`);
    else ids.add(e.id);
    for (const error of erroresDeCampos(e)) errores.push(`${donde}: ${error}`);
  });
  if (errores.length) return errores;

  for (const e of doc.entregables) {
    if (e.padre !== null && !ids.has(e.padre)) errores.push(`Entregable «${e.id}»: su padre «${e.padre}» no existe.`);
    for (const d of e.dependeDe) {
      if (!ids.has(d)) errores.push(`Entregable «${e.id}»: depende de «${d}», que no existe.`);
    }
    for (const a of e.asignados) {
      if (!idsDePersonas.has(a)) errores.push(`Entregable «${e.id}»: está asignado a la persona «${a}», que no existe.`);
    }
    if (e.tag !== null && !idsDeTags.has(e.tag)) errores.push(`Entregable «${e.id}»: lleva el tag «${e.tag}», que no existe.`);
    for (const f of e.focos) {
      if (!idsDeFocos.has(f)) errores.push(`Entregable «${e.id}»: está en el foco «${f}», que no existe.`);
    }
  }
  if (errores.length) return errores;

  const porId = new Map(doc.entregables.map((e) => [e.id, e]));
  for (const e of doc.entregables) {
    const vistos = new Set([e.id]);
    let actual = e.padre;
    while (actual !== null && !vistos.has(actual)) {
      vistos.add(actual);
      actual = porId.get(actual).padre;
    }
    if (actual !== null) {
      errores.push(`Entregable «${e.id}»: la cadena de padres forma un ciclo.`);
      return errores;
    }
  }

  return erroresDeDependencias(indexar(doc.entregables));
}

// ---------------------------------------------------------------------------
// Cambios
// ---------------------------------------------------------------------------

function exigir(indice, id) {
  const e = indice.porId.get(id);
  if (!e) throw new Error(`No existe el entregable «${id}».`);
  return e;
}

/** Id corto al azar que no choca con los existentes. */
export function nuevoId(lista) {
  const usados = new Set(lista.map((e) => e.id));
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const id = Array.from(bytes, (b) => (b % 36).toString(36)).join('');
    if (!usados.has(id)) return id;
  }
}

/** Agrega un entregable como último hijo de `datos.padre` (o como última raíz). */
export function crear(lista, datos) {
  const indice = indexar(lista);
  const e = completar(datos);
  if (typeof e.id !== 'string' || e.id === '') throw new Error('El entregable necesita un id.');
  if (indice.porId.has(e.id)) throw new Error(`Ya existe un entregable con el id «${e.id}».`);
  if (e.padre !== null) exigir(indice, e.padre);
  const errores = erroresDeCampos(e);
  if (errores.length) throw new Error(errores[0]);
  if (e.dependeDe.length) throw new Error('Las dependencias se agregan después de crear el entregable.');
  if (e.asignados.length) throw new Error('Las personas se asignan después de crear el entregable.');
  if (e.tag !== null) throw new Error('El tag se pone después de crear el entregable.');
  if (e.focos.length) throw new Error('Los focos se marcan después de crear el entregable.');
  return ordenar([...lista, e]);
}

/**
 * Cambia campos de un entregable. El padre se cambia con `cambiarPadre`; las
 * personas, con `asignar` y `desasignar` de personas.js; el tag, con `ponerTag`
 * de tags.js; los focos, con `marcar` y `desmarcar` de focos.js. Para una sola dependencia están `agregarDependencia` y
 * `quitarDependencia`.
 */
export function actualizar(lista, id, cambios) {
  const indice = indexar(lista);
  const anterior = exigir(indice, id);
  if ('id' in cambios || 'padre' in cambios) throw new Error('El id y el padre no se cambian con «actualizar».');
  if ('asignados' in cambios) throw new Error('Las personas no se cambian con «actualizar».');
  if ('tag' in cambios) throw new Error('El tag no se cambia con «actualizar».');
  if ('focos' in cambios) throw new Error('Los focos no se cambian con «actualizar».');
  const e = completar({ ...anterior, ...cambios });
  const errores = erroresDeCampos(e);
  if (errores.length) throw new Error(errores[0]);
  const nueva = lista.map((x) => (x.id === id ? e : x));
  if ('dependeDe' in cambios) {
    for (const d of e.dependeDe) exigir(indice, d);
    const conflictos = erroresDeDependencias(indexar(nueva));
    if (conflictos.length) throw new Error(conflictos[0]);
  }
  return nueva;
}

/** Hace que `id` espere a `otro`. */
export function agregarDependencia(lista, id, otro) {
  const e = exigir(indexar(lista), id);
  if (e.dependeDe.includes(otro)) return lista;
  return actualizar(lista, id, { dependeDe: [...e.dependeDe, otro] });
}

/** Hace que `id` deje de esperar a `otro`. */
export function quitarDependencia(lista, id, otro) {
  const e = exigir(indexar(lista), id);
  if (!e.dependeDe.includes(otro)) return lista;
  return actualizar(lista, id, { dependeDe: e.dependeDe.filter((d) => d !== otro) });
}

/** Elimina el entregable con todo lo que cuelga de él y limpia las dependencias que lo apuntaban. */
export function eliminar(lista, id) {
  const indice = indexar(lista);
  exigir(indice, id);
  const fuera = new Set([id, ...descendientes(indice, id)]);
  return lista
    .filter((e) => !fuera.has(e.id))
    .map((e) => (e.dependeDe.some((d) => fuera.has(d)) ? { ...e, dependeDe: e.dependeDe.filter((d) => !fuera.has(d)) } : e));
}

/**
 * Deja a los hijos de `padre` en el orden `orden` (los mismos ids, en otro orden).
 * Cada uno lleva su subárbol: los hermanos ocupan los mismos sitios de la lista
 * y `ordenar` vuelve a poner a cada hijo detrás de su padre.
 */
function reordenarHermanos(lista, indice, padre, orden) {
  const sitios = indice.hijos.get(padre).map((hermano) => lista.findIndex((x) => x.id === hermano));
  const nueva = [...lista];
  orden.forEach((hermano, i) => {
    nueva[sitios[i]] = indice.porId.get(hermano);
  });
  return ordenar(nueva);
}

/** Pone a `id` justo detrás de `referencia`, que tiene que ser su hermano. */
function colocarDetrasDe(lista, id, referencia) {
  const indice = indexar(lista);
  const orden = indice.hijos.get(indice.porId.get(id).padre).filter((hermano) => hermano !== id);
  orden.splice(orden.indexOf(referencia) + 1, 0, id);
  return reordenarHermanos(lista, indice, indice.porId.get(id).padre, orden);
}

/**
 * Agrega un entregable como hermano de `hermano`, justo detrás de él (y de lo
 * que cuelga de él). Su padre es el de `hermano`: el `padre` de `datos` no cuenta.
 */
export function crearDetrasDe(lista, hermano, datos) {
  const e = exigir(indexar(lista), hermano);
  return colocarDetrasDe(crear(lista, { ...datos, padre: e.padre }), datos.id, hermano);
}

/**
 * Duplica el entregable con todo lo que cuelga de él, para usar uno como
 * plantilla de otros. La copia nace como su hermano, justo detrás de él (y de lo
 * que cuelga de él), con su subárbol en el mismo orden.
 *
 * Se copia lo que define el trabajo (nombre, criticidad, urgencia, días,
 * personas, tag, fechas, nota…) y se reinicia lo que describe el avance: nada
 * de la copia nace hecho, despriorizado, con estimación inicial ni revisado.
 * Así una plantilla puede quedarse despriorizada, sin contar, y sus copias
 * nacen activas. Tampoco nace en ningún foco: las marcas dicen con qué se
 * trabaja ahora, no qué es. Solo el nombre de arriba lleva « (copia)».
 *
 * Una dependencia de algo de dentro pasa a la copia de ese algo; una de fuera
 * se conserva. Lo de fuera que esperaba al original no espera a la copia. El
 * original no cambia en nada: si es una raíz con separador conserva su barra, y
 * la copia, que lo copia todo, nace con la suya.
 *
 * @param {(usados: {id: string}[]) => string} crearId da un id que no esté en
 * `usados` (como `nuevoId`); se llama una vez por cada entregable copiado
 * @returns {{lista: object[], ids: Map<string, string>}} la lista nueva y, por
 * cada id copiado, el de su copia (`ids.get(id)` es la copia de arriba)
 */
export function duplicar(lista, id, crearId) {
  const indice = indexar(lista);
  exigir(indice, id);
  const originales = [id, ...descendientes(indice, id)];
  const ids = new Map();
  const usados = [...lista];
  for (const original of originales) {
    const nuevo = crearId(usados);
    if (typeof nuevo !== 'string' || nuevo === '' || usados.some((e) => e.id === nuevo)) throw new Error(`El id «${nuevo}» no vale para la copia: está repetido o vacío.`);
    ids.set(original, nuevo);
    usados.push({ id: nuevo });
  }
  const copias = originales.map((original) => {
    const e = indice.porId.get(original);
    const arriba = original === id;
    return completar({
      ...e,
      id: ids.get(original),
      padre: arriba ? e.padre : ids.get(e.padre),
      nombre: arriba ? `${e.nombre.trimEnd()} (copia)`.trimStart() : e.nombre,
      hecho: false,
      despriorizado: false,
      focos: [],
      estimacionInicial: null,
      revisadoEl: null,
      dependeDe: e.dependeDe.map((d) => ids.get(d) ?? d),
    });
  });
  const nueva = colocarDetrasDe(ordenar([...lista, ...copias]), ids.get(id), id);
  const conflictos = erroresDeDependencias(indexar(nueva));
  if (conflictos.length) throw new Error(`No se puede duplicar: ${conflictos[0]}`);
  return { lista: nueva, ids };
}

/**
 * Mueve el entregable entre sus hermanos: `delta` -1 lo sube, +1 lo baja.
 *
 * `ocultos` son los ids que no se están viendo (lo privado oculto, y lo que
 * dejan fuera los filtros y la búsqueda): el entregable pasa de largo a los
 * hermanos ocultos y queda al otro lado del primero que sí se ve. Si en ese
 * sentido solo quedan ocultos, no se mueve.
 */
export function mover(lista, id, delta, ocultos = new Set()) {
  const indice = indexar(lista);
  const e = exigir(indice, id);
  const hermanos = indice.hijos.get(e.padre);
  let destino = hermanos.indexOf(id) + delta;
  while (ocultos.has(hermanos[destino])) destino += delta;
  if (destino < 0 || destino >= hermanos.length) return lista;
  const orden = hermanos.filter((hermano) => hermano !== id);
  orden.splice(destino, 0, id);
  return reordenarHermanos(lista, indice, e.padre, orden);
}

/**
 * Mete el entregable un nivel: pasa a ser el último hijo de su hermano
 * anterior, con todo lo que cuelga de él. Sigue las reglas de `cambiarPadre`
 * (una raíz privada pierde la marca, y una con separador, el separador; una
 * dependencia que quedaría inválida lo impide).
 *
 * `ocultos`, como en `mover`: el hermano anterior es el anterior que se ve.
 * Sin hermano anterior que se vea, no cambia nada.
 */
export function meterUnNivel(lista, id, ocultos = new Set()) {
  const indice = indexar(lista);
  const e = exigir(indice, id);
  const hermanos = indice.hijos.get(e.padre);
  const nuevoPadre = hermanos.slice(0, hermanos.indexOf(id)).findLast((hermano) => !ocultos.has(hermano));
  return nuevoPadre === undefined ? lista : cambiarPadre(lista, id, nuevoPadre);
}

/**
 * Saca el entregable un nivel: pasa a ser hermano de su padre, justo detrás de
 * él, con todo lo que cuelga de él. Sigue las reglas de `cambiarPadre`. Una raíz
 * no se puede sacar más: no cambia nada.
 */
export function sacarUnNivel(lista, id) {
  const indice = indexar(lista);
  const e = exigir(indice, id);
  if (e.padre === null) return lista;
  const abuelo = indice.porId.get(e.padre).padre;
  return colocarDetrasDe(cambiarPadre(lista, id, abuelo), id, e.padre);
}

/**
 * Cuelga el entregable (con su subárbol) de otro padre, como último hijo. `null` lo vuelve raíz.
 * Una raíz privada deja de serlo al colgarla de otro: pasa a ser tan privada como su raíz nueva.
 * Con el separador pasa lo mismo: solo una raíz lo lleva, y al volver a ser raíz no lo recupera.
 */
export function cambiarPadre(lista, id, nuevoPadre) {
  const indice = indexar(lista);
  const e = exigir(indice, id);
  if (nuevoPadre === e.padre) return lista;
  if (nuevoPadre !== null) {
    exigir(indice, nuevoPadre);
    if (nuevoPadre === id) throw new Error('Un entregable no puede ser su propio padre.');
    if (descendientes(indice, id).includes(nuevoPadre)) {
      throw new Error('No se puede mover un entregable dentro de uno de sus descendientes.');
    }
  }
  const movido = { ...e, padre: nuevoPadre, privado: nuevoPadre === null && e.privado, separador: nuevoPadre === null && e.separador };
  const nueva = ordenar([...lista.filter((x) => x.id !== id), movido]);
  const conflictos = erroresDeDependencias(indexar(nueva));
  if (conflictos.length) throw new Error(`No se puede mover: ${conflictos[0]} Quita antes esa dependencia.`);
  return nueva;
}

/** Ids que pueden ser padre de `id`: todos menos él y sus descendientes. */
export function candidatosAPadre(lista, id) {
  const indice = indexar(lista);
  const fuera = new Set([id, ...descendientes(indice, id)]);
  return lista.filter((e) => !fuera.has(e.id)).map((e) => e.id);
}

/**
 * Ids de los que `id` puede pasar a depender sin romper ninguna regla (las de
 * `erroresDeDependencias`), en el orden de la lista.
 *
 * Es lo mismo que probar a agregar cada uno y validar, pero de una pasada: con
 * cientos de entregables, validar uno por uno tardaba lo bastante como para
 * notarse al abrir el buscador del detalle. Con el documento válido, la
 * dependencia nueva solo puede romper algo por sí misma: es su ancestro o su
 * descendiente, o cierra un bloqueo circular. Lo último pasa si el otro ya
 * necesita (en cadena, como en `erroresDeDependencias`) al propio `id` o a algo
 * que cuelga de él, que heredaría la dependencia. Un documento que ya tiene
 * errores no admite ninguna.
 */
export function candidatosADependencia(lista, id) {
  const indice = indexar(lista);
  const e = exigir(indice, id);
  if (erroresDeDependencias(indice).length > 0) return [];
  const { porId, hijos } = indice;

  // Quién necesita a quién, al revés: para cada uno, los que lo necesitan.
  const loNecesitan = new Map([...porId.keys()].map((x) => [x, []]));
  const bajar = (actual, heredadas) => {
    const deps = [...new Set([...heredadas, ...porId.get(actual).dependeDe])];
    for (const necesitado of [...deps, ...hijos.get(actual)]) loNecesitan.get(necesitado).push(actual);
    for (const hijo of hijos.get(actual)) bajar(hijo, deps);
  };
  for (const raiz of hijos.get(null)) bajar(raiz, []);

  // Lo que ya necesita al propio `id` o a algo que cuelga de él (sus ancestros
  // incluidos, que necesitan a sus hijos), y el propio subárbol.
  const fuera = new Set([id, ...descendientes(indice, id)]);
  const pendientes = [...fuera];
  while (pendientes.length > 0) {
    for (const otro of loNecesitan.get(pendientes.pop())) {
      if (fuera.has(otro)) continue;
      fuera.add(otro);
      pendientes.push(otro);
    }
  }
  for (const ancestro of ancestros(indice, id)) fuera.add(ancestro);
  return lista.filter((otro) => !fuera.has(otro.id) && !e.dependeDe.includes(otro.id)).map((otro) => otro.id);
}
