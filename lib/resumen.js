// Resumen en texto para compartir fuera de la herramienta: por chat, por
// correo o donde haga falta. Es texto llano, con lo que se lee de un vistazo:
// si llega a su fecha, cuánto trabajo falta y qué está sin definir. Módulo puro.
//
// El nombre va entre asteriscos, que en los chats más usados sale en negrita y
// en el resto se lee igual.

import { formatoDia, formatoFecha } from './fechas.js';
import { formatoDias } from './sumas.js';

const nombreDe = (entregable) => entregable.nombre.trim() || '(sin nombre)';
const plural = (cantidad, uno, varios) => `${cantidad} ${cantidad === 1 ? uno : varios}`;
const tareas = (cantidad) => plural(cantidad, 'tarea', 'tareas');

/** "quedan 80 días hábiles", "quedan 3,5 días hábiles", "queda 1 día hábil". Redondea: con diez o más, a días enteros; con menos, a un decimal. */
function diasHabilesQueQuedan(habiles) {
  const redondeado = habiles >= 10 ? Math.round(habiles) : Math.round(habiles * 10) / 10;
  return redondeado === 1 ? 'queda 1 día hábil' : `quedan ${String(redondeado).replace('.', ',')} días hábiles`;
}

/** El veredicto de cada estado de un plazo (ver `plazosDe`), con su color. */
const VEREDICTO = {
  vencida: '🔴 La fecha ya pasó',
  'no-llega': '🔴 No llega',
  justo: '🟡 Llega justo',
  'por-definir': '🟡 No se sabe si llega',
  llega: '🟢 Llega',
};

/** Lo que se dice en corto, junto a la fecha de un hijo, de un plazo que pide atención. */
const AVISO = { vencida: '🔴 ya pasó', 'no-llega': '🔴 no llega', justo: '🟡 justo' };

/**
 * Prepara el resumen de un documento en un momento dado.
 *
 * @param {ReturnType<import('./sumas.js').derivar>} derivados
 * @param {ReturnType<import('./plazo.js').plazosDe>} plazos los de `derivados` a `ahora`
 * @param {string} ahora un momento como los que da `momentoLocal`
 * @returns {{deEntregable: (id: string) => string, general: () => string}}
 * `deEntregable`: un entregable con sus hijos directos. `general`: todas las
 * raíces, sin sus hijos; las despriorizadas no salen.
 */
export function resumenes(derivados, plazos, ahora) {
  const { indice, porId } = derivados;
  const anioActual = Number(ahora.slice(0, 4));
  const fecha = (e) => formatoFecha(e.fechaTentativa, anioActual);

  /** "falta definir 1 tarea y faltan tareas por identificar": por qué no se sabe si llega. */
  const queFaltaDefinir = (info) =>
    [
      info.suma.noDefinidas > 0 && `falta definir ${tareas(info.suma.noDefinidas)}`,
      info.suma.incompletas > 0 && 'faltan tareas por identificar',
    ]
      .filter(Boolean)
      .join(' y ') || 'depende de algo que está sin definir';

  function lineaDeEstado(info, plazo) {
    if (info.despriorizado) return '⚪ Despriorizado: ya no se hará';
    if (info.hecho) return '✅ Hecho';
    if (!plazo) return '⚪ Sin fecha tentativa';
    if (plazo.estado === 'vencida') return VEREDICTO.vencida;
    if (plazo.estado === 'por-definir') return `${VEREDICTO['por-definir']}: ${queFaltaDefinir(info)}`;
    // Lo que necesita solo se dice cuando no es, sin más, el trabajo que falta.
    if (plazo.necesita === info.suma.confirmados) return VEREDICTO[plazo.estado];
    const motivo = plazo.porEspera ? 'contando lo que tiene que esperar' : 'con trabajo en paralelo';
    return `${VEREDICTO[plazo.estado]}: necesita ${plazo.esMinimo ? 'al menos ' : ''}${formatoDias(plazo.necesita)}, ${motivo}`;
  }

  /** "Faltan 12 d de trabajo y 1 tarea sin definir · quedan 79 días hábiles · ya hechos 2 d". */
  function lineaDeTrabajo(e, info, plazo) {
    if (info.despriorizado) return null;
    if (info.hecho) return info.suma.hechos > 0 ? `Trabajo hecho: ${formatoDias(info.suma.hechos)}` : null;
    const partes = [];
    if (info.esHoja && e.dias === null) {
      partes.push('Falta definir cuánto trabajo queda');
    } else {
      // Si el estado ya dice qué falta definir, aquí no se repite.
      const sinDefinir = info.suma.noDefinidas > 0 && plazo?.estado !== 'por-definir' ? ` y ${tareas(info.suma.noDefinidas)} sin definir` : '';
      partes.push(`Faltan ${formatoDias(info.suma.confirmados)} de trabajo${sinDefinir}`);
    }
    if (plazo && plazo.estado !== 'vencida') partes.push(diasHabilesQueQuedan(plazo.habiles));
    if (info.suma.hechos > 0) partes.push(`ya hechos ${formatoDias(info.suma.hechos)}`);
    return partes.join(' · ');
  }

  /** "• Diseño: faltan 3 d y 1 tarea sin definir · para el 8 ene 9am (🔴 no llega) · espera a Contenido". */
  function lineaDeHijo(id) {
    const e = indice.porId.get(id);
    const info = porId.get(id);
    if (info.despriorizado) return `• ${nombreDe(e)}: despriorizado, ya no se hará`;
    if (info.hecho) return `• ${nombreDe(e)}: hecho ✅`;
    const partes = [];
    if (info.esHoja && e.dias === null) partes.push('sin definir');
    else partes.push(`faltan ${formatoDias(info.suma.confirmados)}${info.suma.noDefinidas > 0 ? ` y ${tareas(info.suma.noDefinidas)} sin definir` : ''}`);
    if (e.fechaTentativa) {
      const aviso = AVISO[plazos.get(id)?.estado];
      partes.push(`para el ${fecha(e)}${aviso ? ` (${aviso})` : ''}`);
    }
    if (info.bloqueadoPor.length > 0) partes.push(`espera a ${info.bloqueadoPor.map((d) => nombreDe(indice.porId.get(d))).join(', ')}`);
    return `• ${nombreDe(e)}: ${partes.join(' · ')}`;
  }

  function bloque(id, { conHijos }) {
    const e = indice.porId.get(id);
    const info = porId.get(id);
    const plazo = plazos.get(id);
    return [
      `*${nombreDe(e)}*${e.fechaTentativa ? ` — ${fecha(e)}` : ''}`,
      lineaDeEstado(info, plazo),
      lineaDeTrabajo(e, info, plazo),
      ...(conHijos && info.pendiente ? indice.hijos.get(id).map(lineaDeHijo) : []),
    ]
      .filter(Boolean)
      .join('\n');
  }

  const hoy = formatoDia(ahora, anioActual);

  return {
    deEntregable: (id) => `${bloque(id, { conHijos: true })}\n\nEstado al ${hoy}.\n`,

    general() {
      const { total } = derivados.resumen;
      const raices = indice.hijos.get(null).filter((id) => !porId.get(id).despriorizado);
      const sinDefinir = total.noDefinidas > 0 ? ` y ${tareas(total.noDefinidas)} sin definir` : '';
      return [
        `*Resumen de entregables* — al ${hoy}\nEn total faltan ${formatoDias(total.confirmados)} de trabajo${sinDefinir}.`,
        ...raices.map((id) => bloque(id, { conHijos: false })),
      ].join('\n\n') + '\n';
    },
  };
}
