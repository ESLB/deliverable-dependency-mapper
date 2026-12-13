// El buscador del detalle, con el que se elige un entregable en «Depende de» y
// en «Padre»: en qué orden se ofrecen y cuáles coinciden con lo escrito.
// Módulo puro.
//
// Con cientos de entregables, un desplegable con el árbol entero no servía
// para encontrar nada. Se escribe parte del nombre y la lista enseña primero
// lo más cercano al entregable del detalle, que suele ser lo que se busca.

import { ancestros } from './arbol.js';
import { palabrasDe } from './filtros.js';
import { normalizarTexto } from './texto.js';

/**
 * Ordena `ids` por cercanía al entregable `id`, el del detalle:
 *
 * 1. sus hermanos (de una raíz, las demás raíces);
 * 2. lo que cuelga de su padre (el padre incluido), luego lo que cuelga de su
 *    abuelo, y así hacia arriba hasta su raíz;
 * 3. el resto.
 *
 * Dentro de cada grupo, lo pendiente antes que lo hecho o despriorizado, que
 * se puede elegir pero rara vez se busca; a igualdad, el orden del árbol.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {string} id
 * @param {Iterable<string>} ids
 * @returns {string[]}
 */
export function ordenarPorCercania(derivados, id, ids) {
  const { indice, porId } = derivados;
  const lugarEnElArbol = new Map([...porId.keys()].map((otro, lugar) => [otro, lugar]));
  const padre = indice.porId.get(id).padre;
  // Cuánto hay que subir desde el propio para llegar a cada ancestro: el padre está a 1.
  const altura = new Map(ancestros(indice, id).map((ancestro, i) => [ancestro, i + 1]));
  const lejos = altura.size + 1;
  const grupo = (otro) => {
    if (indice.porId.get(otro).padre === padre) return 0;
    // El ancestro común más cercano: se sube desde `otro` hasta dar con uno del propio.
    for (let actual = otro; actual !== null; actual = indice.porId.get(actual).padre) {
      if (altura.has(actual)) return altura.get(actual);
    }
    return lejos;
  };
  const claves = new Map([...ids].map((otro) => [otro, [grupo(otro), porId.get(otro).pendiente ? 0 : 1, lugarEnElArbol.get(otro)]]));
  return [...claves.keys()].sort((a, b) => {
    const [ga, pa, la] = claves.get(a);
    const [gb, pb, lb] = claves.get(b);
    return ga - gb || pa - pb || la - lb;
  });
}

/**
 * Lo que hace falta para buscar entre `ids` sin repetir trabajo en cada tecla:
 * el nombre y la ruta de cada uno, ya escritos para comparar. Conserva el orden.
 *
 * @param {ReturnType<import('./arbol.js').indexar>} indice
 * @param {string[]} ids
 * @returns {{id: string, nombre: string, ruta: string}[]}
 */
export function prepararBusqueda(indice, ids) {
  return ids.map((id) => ({
    id,
    nombre: normalizarTexto(indice.porId.get(id).nombre),
    ruta: ancestros(indice, id).map((ancestro) => normalizarTexto(indice.porId.get(ancestro).nombre)).join(' '),
  }));
}

/**
 * Los ids que coinciden con `texto`, con las reglas de la búsqueda de la barra
 * (varias palabras en cualquier orden, sin mayúsculas ni tildes). Cada palabra
 * puede estar en el nombre o en la ruta, así «web maqueta» encuentra la
 * maqueta que cuelga de la web. Primero van los que tienen todas las palabras
 * en el nombre y después los que coinciden gracias a la ruta: si no, al
 * escribir el nombre de una rama, todo lo que cuelga de ella taparía a lo que
 * se llama así. Cada grupo conserva el orden recibido. Sin palabras, todos.
 *
 * @param {ReturnType<typeof prepararBusqueda>} preparados
 * @param {string} texto
 * @returns {string[]}
 */
export function buscarEntre(preparados, texto) {
  const palabras = palabrasDe(texto);
  if (palabras.length === 0) return preparados.map(({ id }) => id);
  const enElNombre = [];
  const porLaRuta = [];
  for (const { id, nombre, ruta } of preparados) {
    if (palabras.every((palabra) => nombre.includes(palabra))) enElNombre.push(id);
    else if (palabras.every((palabra) => nombre.includes(palabra) || ruta.includes(palabra))) porLaRuta.push(id);
  }
  return [...enElNombre, ...porLaRuta];
}
