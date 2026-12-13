// El programa del Gantt: cuándo empieza y cuándo termina cada cosa pendiente,
// sobre el calendario de feriados y días libres. Módulo puro y de solo lectura:
// no cambia ninguna cuenta de la tabla, la dibuja en el tiempo.
//
// Tiene que contar lo mismo que la duración (ver reglas.js y `derivar`): lo
// paralelizable se superpone y lo demás va en fila. Por eso trabaja con los
// mismos datos derivados (`info.enParalelo`, bloqueos) y no los recalcula.
//
// Ámbitos. El documento entero es un ámbito, y cada rama que cuenta entera
// como paralelizable (`info.enParalelo`) es otro, anidado: por fuera se
// superpone con lo demás y por dentro tiene su propia fila. Las piezas de un
// ámbito se buscan bajando por las ramas que no son paralelas:
//
// - Piezas paralelas (hojas y ramas con `enParalelo`): empiezan todas al
//   principio del ámbito, o en su inicio efectivo si es posterior.
// - Piezas en fila (las demás hojas): hacen cola detrás de la pieza paralela
//   que termina más tarde, en el orden del árbol. Cada una empieza en lo más
//   tardío entre el cursor de la fila, el fin de todo lo que espera y su
//   inicio efectivo, y deja el cursor en su fin.
//
// Así, sin inicios, tamaños, feriados, días libres ni dependencias, un ámbito
// dura lo más largo de lo paralelo más lo que va en fila: su `duracion.dias`.
//
// Si algo espera a otra cosa que todavía no está programada, se programa
// primero esa otra (toma el cursor de su ámbito en ese momento): una
// dependencia puede adelantar a una hoja en su fila.

import { avanzarPosicion, calendarioDe, momentoDe, posicionDe, primeraPosicionHabil } from './calendario.js';
import { TAMANOS } from './reglas.js';

const MINUTOS_POR_DIA = 1440;

/**
 * Si una posición es posterior a otra, al minuto. Las posiciones llevan
 * decimales (ver calendario.js), y un resto de 1e-10 no puede alargar una rama
 * ni hacer que dos barras seguidas se pisen.
 */
const posterior = (a, b) => Math.round(a) > Math.round(b);

/** La posición de las 9am de un día "AAAA-MM-DD": un inicio cuenta desde el principio de la jornada. */
const posicionDelDia = (dia) => posicionDe(`${dia}T09:00`);

/**
 * Cuánto mide la barra de una hoja, en días hábiles.
 * - 'definida': sus días.
 * - 'estimada': sin días pero con tamaño, lo que dice el tamaño (ver `TAMANOS`).
 * - 'sin-definir': ni lo uno ni lo otro; 0.
 * @returns {{tipo: 'definida'|'estimada'|'sin-definir', dias: number}}
 */
export function largoDeHoja({ dias, tamano }) {
  if (dias !== null) return { tipo: 'definida', dias };
  if (tamano) return { tipo: 'estimada', dias: TAMANOS[tamano] };
  return { tipo: 'sin-definir', dias: 0 };
}

/**
 * @typedef {{causa: 'espera'|'fila'|'inicio', de: string}} MotivoDeInicio
 * Por qué algo empieza cuando empieza, si no es simplemente «ya»:
 * - 'espera': espera a `de`, que termina justo entonces;
 * - 'fila': hace fila detrás de `de` (la hoja anterior de su fila, la pieza
 *   paralela más larga de su ámbito o una rama alargada por su tamaño);
 * - 'inicio': el inicio («no antes de») de `de`, que es él mismo o un ancestro.
 */

/**
 * @typedef {(
 *   {tipo: 'no-cabe', tamano: string, finEsperado: string, finDeHijos: string} |
 *   {tipo: 'arranca-tarde', inicio: string, empieza: string, causa: 'espera'|'fila'|'inicio', de: string} |
 *   {tipo: 'pasa-su-fecha', fecha: string, fin: string}
 * )} Descuadre
 * - 'no-cabe': una rama sin definir del todo cuyo contenido termina después de
 *   lo que dice su tamaño (`finEsperado`, contado desde su inicio).
 * - 'arranca-tarde': tiene inicio propio (`inicio`, un día) y empieza
 *   (`empieza`) un día posterior a ese inicio (o a hoy, si ya pasó) por algo que
 *   no es saltar días no hábiles: espera a `de`, hace fila detrás de `de`, o
 *   el inicio de `de` (un ancestro o algo que cuelga de ella) es posterior.
 * - 'pasa-su-fecha': termina (`fin`) después de su fecha tentativa (`fecha`).
 */

/**
 * @typedef {{
 *   inicio: string, fin: string,
 *   tipo: 'definida'|'estimada'|'sin-definir'|'rama',
 *   dias: number|null,
 *   finDeHijos: string|null, estimadoDesde: string|null,
 *   motivoDeInicio: MotivoDeInicio|null,
 *   descuadres: Descuadre[],
 * }} Barra
 * Momentos "AAAA-MM-DDTHH:MM".
 * - `dias`: lo que mide una hoja (ver `largoDeHoja`); null en una rama.
 * - `finDeHijos`: en una rama, donde termina lo que cuelga de ella; null en una hoja.
 * - `estimadoDesde`: en una rama alargada por su tamaño, donde empieza el tramo
 *   estimado (gris), que va hasta `fin`; si no, null.
 * - `motivoDeInicio`: lo que le impide empezar antes (lo más tardío de lo que
 *   lo retiene); null si solo lo retiene el principio del programa. Lo que se
 *   corre además por días no hábiles (feriados, fines de semana, días libres
 *   de sus personas) no tiene motivo propio.
 */

/**
 * @typedef {{persona: string, hojas: [string, string], desde: string, hasta: string}} Cruce
 * Dos hojas definidas y con días de una misma persona que se pisan de `desde` a
 * `hasta`. Las hojas van por orden de inicio.
 */

/**
 * Programa lo pendiente en el tiempo.
 *
 * Una hoja empieza en el primer momento hábil para sus personas (feriados y
 * sus días libres; ver calendario.js) y avanza con ese mismo calendario lo que
 * mide (ver `largoDeHoja`). Una rama va del inicio más temprano al fin más
 * tardío de lo pendiente que cuelga de ella; si no cuelga nada pendiente, es
 * un punto donde empezaría su primera hoja.
 *
 * Tamaño de una rama: solo cuenta si no está del todo definida (tiene hojas
 * sin días o algún desglose incompleto). Entonces se espera que termine en su
 * inicio más los días de su tamaño (solo con feriados). Si eso es después de
 * lo que cuelga de ella, la rama se alarga hasta ahí con un tramo estimado: ese
 * es el fin que ven quienes la esperan, y si la rama va en fila (no es
 * paralela) el cursor de su ámbito avanza hasta él. Si lo que cuelga termina
 * después, es un descuadre 'no-cabe'. Los días de una rama (su objetivo) no cuentan.
 *
 * Inicio efectivo: el más tardío entre el `inicio` propio y el de sus
 * ancestros, desde las 9am de ese día.
 *
 * Lo hecho y lo despriorizado no aparece.
 *
 * @param {{feriados?: object[], personas?: object[]}} doc de él salen el calendario y las personas
 * @param {ReturnType<import('./sumas.js').derivar>} derivados los entregables que se programan (pueden ser sin lo privado)
 * @param {string} ahora un momento como los que da `momentoLocal`
 * @returns {{
 *   inicio: string, fin: string,
 *   porId: Map<string, Barra>,
 *   cruces: Cruce[],
 *   crucesPorPersona: Map<string, Cruce[]>,
 *   crucesPorHoja: Map<string, Cruce[]>,
 * }}
 * `inicio`: el primer momento hábil desde `ahora`, donde empieza todo.
 * `fin`: el fin más tardío (o `inicio` si no hay nada pendiente).
 * `porId`: lo pendiente, en el orden del árbol. Los mapas de cruces solo tienen
 * a las personas y las hojas con alguno.
 */
export function programar(doc, derivados, ahora) {
  const { indice, porId: infos } = derivados;
  const calendario = calendarioDe(doc);
  const soloFeriados = { calendario };
  const deSusPersonas = (id) => ({ calendario, personas: indice.porId.get(id).asignados });
  const pendiente = (id) => infos.get(id)?.pendiente === true;
  const posicionDeAhora = posicionDe(ahora);
  const comienzo = primeraPosicionHabil(posicionDeAhora, soloFeriados);
  /**
   * Si `a` cae después de `b` contando solo tiempo hábil. Una pieza que no mide
   * nada se pone donde empezaría (el lunes a las 9am), y eso no es terminar
   * después de una fecha del viernes a las 6pm: entre las dos no hay trabajo.
   */
  const despuesDe = (a, b) => posterior(a, primeraPosicionHabil(b, soloFeriados));

  // Inicio efectivo de cada uno: {posicion, de} o null. A igualdad gana el propio.
  const inicioEfectivo = new Map();
  const heredarInicio = (id, deArriba) => {
    const propio = indice.porId.get(id).inicio;
    let efectivo = deArriba;
    if (propio) {
      const posicion = posicionDelDia(propio);
      if (!deArriba || posicion >= deArriba.posicion) efectivo = { posicion, de: id };
    }
    inicioEfectivo.set(id, efectivo);
    for (const hijo of indice.hijos.get(id)) heredarInicio(hijo, efectivo);
  };
  for (const raiz of indice.hijos.get(null)) heredarInicio(raiz, null);
  const comoCandidato = (efectivo) => efectivo && { posicion: efectivo.posicion, motivo: { causa: 'inicio', de: efectivo.de } };

  // Ámbitos: el del documento (clave null) y uno por rama paralela pendiente.
  // `ambitoDe` dice en qué ámbito está cada uno: una rama paralela es una pieza
  // del ámbito que la contiene; lo que cuelga de ella, del suyo.
  const ambitos = new Map();
  const ambitoDe = new Map();
  const nuevoAmbito = (clave, contenedor) => {
    const ambito = { clave, contenedor, paralelas: [], inicio: null, cursor: null };
    ambitos.set(clave, ambito);
    return ambito;
  };
  const repartir = (id, ambito) => {
    if (!pendiente(id)) return;
    const info = infos.get(id);
    ambitoDe.set(id, ambito);
    if (info.enParalelo) ambito.paralelas.push(id);
    if (info.esHoja) return;
    const dentro = info.enParalelo ? nuevoAmbito(id, ambito) : ambito;
    for (const hijo of indice.hijos.get(id)) repartir(hijo, dentro);
  };
  const delDocumento = nuevoAmbito(null, null);
  for (const raiz of indice.hijos.get(null)) repartir(raiz, delDocumento);

  // Un candidato es {posicion, motivo}. Se elige el más tardío; a igualdad, el
  // primero, así que van en orden de preferencia para explicar: el inicio,
  // luego lo que espera, luego la fila.
  const elegir = (candidatos) => candidatos.filter(Boolean).reduce((mejor, otro) => (otro.posicion > mejor.posicion ? otro : mejor));

  /** Donde empieza un ámbito: el del documento, ya; uno anidado, con su contenedor o en su inicio efectivo si es posterior. */
  const inicioDe = (ambito) => {
    if (!ambito.inicio) {
      ambito.inicio =
        ambito.contenedor === null
          ? { posicion: comienzo, motivo: null }
          : elegir([comoCandidato(inicioEfectivo.get(ambito.clave)), inicioDe(ambito.contenedor)]);
    }
    return ambito.inicio;
  };

  /**
   * El cursor de la fila de un ámbito. La primera vez se programan sus piezas
   * paralelas, porque la fila empieza cuando termina la más larga. Esas piezas
   * no esperan a nada de fuera (si esperaran, no serían paralelas), así que
   * programarlas no necesita ninguna otra fila.
   */
  const cursorDe = (ambito) => {
    if (ambito.cursor) return ambito.cursor;
    let cursor = inicioDe(ambito);
    ambito.cursor = cursor; // provisional: con datos válidos nadie lo lee mientras tanto
    for (const pieza of ambito.paralelas) {
      const barra = cerrar(pieza);
      if (barra && barra.fin > cursor.posicion) cursor = { posicion: barra.fin, motivo: { causa: 'fila', de: pieza } };
    }
    ambito.cursor = cursor;
    return cursor;
  };

  /** Lo pendiente a lo que espera: lo suyo primero, luego lo heredado de sus ancestros. */
  const esperasDe = (info) => [...new Set([...info.bloqueadoPor, ...info.bloqueoHeredado])];

  /** Candidatos por lo que espera; programa antes lo que haga falta. */
  const porEsperas = (id) =>
    esperasDe(infos.get(id)).map((otro) => {
      const barra = cerrar(otro);
      return barra && { posicion: barra.fin, motivo: { causa: 'espera', de: otro } };
    });

  // Lo programado, con posiciones (minutos) en vez de momentos.
  const programadas = new Map();
  const enCurso = new Set();

  const programarHoja = (id) => {
    const info = infos.get(id);
    const ambito = ambitoDe.get(id);
    const { tipo, dias } = largoDeHoja(indice.porId.get(id));
    const candidatos = [comoCandidato(inicioEfectivo.get(id)), ...porEsperas(id)];
    // Lo que espera se programa antes de mirar el cursor: puede moverlo.
    candidatos.push(info.enParalelo ? inicioDe(ambito) : cursorDe(ambito));
    const elegido = elegir(candidatos);
    const inicio = primeraPosicionHabil(elegido.posicion, deSusPersonas(id));
    const fin = avanzarPosicion(inicio, dias, deSusPersonas(id));
    if (!info.enParalelo) ambito.cursor = { posicion: fin, motivo: { causa: 'fila', de: id } };
    return { inicio, fin, tipo, dias, finDeHijos: null, estimadoDesde: null, motivo: elegido.motivo, descuadres: [] };
  };

  const programarRama = (id) => {
    const info = infos.get(id);
    const e = indice.porId.get(id);
    const ambito = ambitoDe.get(id);
    const deHijos = indice.hijos.get(id).filter(pendiente).map(cerrar).filter(Boolean);
    let inicio;
    let motivo;
    let finDeHijos;
    if (deHijos.length > 0) {
      const primera = deHijos.reduce((antes, otra) => (otra.inicio < antes.inicio ? otra : antes));
      inicio = primera.inicio;
      motivo = primera.motivo;
      finDeHijos = Math.max(...deHijos.map((barra) => barra.fin));
    } else {
      // Nada pendiente debajo: es un punto donde empezaría su primera hoja.
      const elegido = info.enParalelo
        ? inicioDe(ambitos.get(id))
        : elegir([comoCandidato(inicioEfectivo.get(id)), ...porEsperas(id), cursorDe(ambito)]);
      inicio = primeraPosicionHabil(elegido.posicion, soloFeriados);
      motivo = elegido.motivo;
      finDeHijos = inicio;
    }

    const barra = { inicio, fin: finDeHijos, tipo: 'rama', dias: null, finDeHijos, estimadoDesde: null, motivo, descuadres: [] };
    const definida = info.suma.noDefinidas === 0 && info.suma.incompletas === 0;
    if (!definida && e.tamano) {
      const finEsperado = avanzarPosicion(inicio, TAMANOS[e.tamano], soloFeriados);
      if (despuesDe(finEsperado, finDeHijos)) {
        barra.fin = finEsperado;
        barra.estimadoDesde = finDeHijos;
        if (!info.enParalelo && posterior(finEsperado, cursorDe(ambito).posicion)) {
          ambito.cursor = { posicion: finEsperado, motivo: { causa: 'fila', de: id } };
        }
      } else if (despuesDe(finDeHijos, finEsperado)) {
        barra.descuadres.push({ tipo: 'no-cabe', tamano: e.tamano, finEsperado, finDeHijos });
      }
    }
    return barra;
  };

  /**
   * Programa un entregable pendiente (una rama, con lo que cuelga de ella) y
   * devuelve su barra, o la que ya tenía. La validación no admite bloqueos
   * circulares; si llegara uno, lo que está a medio programar se toma como si
   * no hiciera esperar (null) y el cálculo termina igual.
   */
  function cerrar(id) {
    if (programadas.has(id)) return programadas.get(id);
    if (enCurso.has(id) || !pendiente(id)) return null;
    enCurso.add(id);
    const barra = infos.get(id).esHoja ? programarHoja(id) : programarRama(id);
    enCurso.delete(id);
    programadas.set(id, barra);
    return barra;
  }
  for (const raiz of indice.hijos.get(null)) cerrar(raiz);

  // Descuadres que se ven con todo ya programado.
  const dia = (posicion) => Math.floor(Math.round(posicion) / MINUTOS_POR_DIA);
  for (const [id, barra] of programadas) {
    const e = indice.porId.get(id);
    const { motivo } = barra;
    if (e.inicio && motivo && !(motivo.causa === 'inicio' && motivo.de === id)) {
      // Sin esperas ni fila habría empezado aquí; lo que va de un día a otro por días no hábiles no es un descuadre.
      const sinEsperas = primeraPosicionHabil(Math.max(posicionDelDia(e.inicio), posicionDeAhora), infos.get(id).esHoja ? deSusPersonas(id) : soloFeriados);
      if (dia(barra.inicio) > dia(sinEsperas)) {
        barra.descuadres.push({ tipo: 'arranca-tarde', inicio: e.inicio, empieza: barra.inicio, causa: motivo.causa, de: motivo.de });
      }
    }
    if (e.fechaTentativa && despuesDe(barra.fin, posicionDe(e.fechaTentativa))) {
      barra.descuadres.push({ tipo: 'pasa-su-fecha', fecha: e.fechaTentativa, fin: barra.fin });
    }
  }

  // Cruces: por persona, hojas definidas y con días que se pisan.
  const hojasPorPersona = new Map();
  for (const [id, barra] of programadas) {
    if (barra.tipo !== 'definida' || !(barra.dias > 0)) continue;
    for (const persona of indice.porId.get(id).asignados) {
      if (!hojasPorPersona.has(persona)) hojasPorPersona.set(persona, []);
      hojasPorPersona.get(persona).push({ id, ...barra });
    }
  }
  const cruces = [];
  for (const [persona, hojas] of hojasPorPersona) {
    hojas.sort((a, b) => a.inicio - b.inicio);
    for (let i = 0; i < hojas.length; i += 1) {
      const a = hojas[i];
      // Ordenadas por inicio, las que se pisan con `a` son las que empiezan antes de que termine.
      for (let j = i + 1; j < hojas.length && posterior(a.fin, hojas[j].inicio); j += 1) {
        const b = hojas[j];
        cruces.push({ persona, hojas: [a.id, b.id], desde: b.inicio, hasta: Math.min(a.fin, b.fin) });
      }
    }
  }
  const crucesPorPersona = new Map();
  const crucesPorHoja = new Map();
  const anotar = (mapa, clave, cruce) => {
    if (!mapa.has(clave)) mapa.set(clave, []);
    mapa.get(clave).push(cruce);
  };
  const crucesConMomentos = cruces.map((cruce) => ({ ...cruce, desde: momentoDe(cruce.desde), hasta: momentoDe(cruce.hasta) }));
  for (const cruce of crucesConMomentos) {
    anotar(crucesPorPersona, cruce.persona, cruce);
    for (const hoja of cruce.hojas) anotar(crucesPorHoja, hoja, cruce);
  }

  // Salida, con momentos y en el orden del árbol.
  const conMomento = (posicion) => (posicion === null ? null : momentoDe(posicion));
  const porId = new Map();
  let fin = comienzo;
  for (const id of infos.keys()) {
    const barra = programadas.get(id);
    if (!barra) continue;
    fin = Math.max(fin, barra.fin);
    porId.set(id, {
      inicio: momentoDe(barra.inicio),
      fin: momentoDe(barra.fin),
      tipo: barra.tipo,
      dias: barra.dias,
      finDeHijos: conMomento(barra.finDeHijos),
      estimadoDesde: conMomento(barra.estimadoDesde),
      motivoDeInicio: barra.motivo,
      descuadres: barra.descuadres.map((descuadre) => {
        if (descuadre.tipo === 'no-cabe') return { ...descuadre, finEsperado: momentoDe(descuadre.finEsperado), finDeHijos: momentoDe(descuadre.finDeHijos) };
        if (descuadre.tipo === 'arranca-tarde') return { ...descuadre, empieza: momentoDe(descuadre.empieza) };
        return { ...descuadre, fin: momentoDe(descuadre.fin) };
      }),
    });
  }

  return { inicio: momentoDe(comienzo), fin: momentoDe(fin), porId, cruces: crucesConMomentos, crucesPorPersona, crucesPorHoja };
}
