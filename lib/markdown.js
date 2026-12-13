// Exportación del árbol completo a Markdown. Módulo puro.

import { formatoFecha } from './fechas.js';
import { bloquesDeNota } from './notas.js';
import { ETIQUETAS, estimacionDe } from './reglas.js';
import { raicesConBarraEncima } from './separadores.js';
import { derivar, formatoDias, textoSuma } from './sumas.js';

/** Escapa lo que Markdown leería como formato, para que un nombre se lea tal cual. */
export const escapar = (texto) => texto.replace(/([\\`*_[\]<>|])/g, '\\$1');

/**
 * La nota como líneas de Markdown: conserva la negrita y las viñetas, y escapa
 * el resto para que el texto no se lea como formato.
 */
function lineasDeNota(nota) {
  const texto = (partes) => partes.map((parte) => (parte.negrita ? `**${escapar(parte.texto)}**` : escapar(parte.texto))).join('');
  const lineas = [];
  const escribir = (items, nivel) => {
    for (const item of items) {
      lineas.push(`${'  '.repeat(nivel)}- ${texto(item.partes)}`);
      escribir(item.hijos, nivel + 1);
    }
  };
  for (const bloque of bloquesDeNota(nota)) {
    if (lineas.length > 0) lineas.push('');
    if (bloque.tipo === 'lista') escribir(bloque.items, 0);
    else for (const linea of bloque.lineas) lineas.push(texto(linea));
  }
  return lineas;
}

function filaResumen(titulo, suma) {
  return `| ${titulo} | ${formatoDias(suma.confirmados)} | ${suma.noDefinidas} | ${suma.incompletas} |`;
}

/**
 * @param {object[]} lista entregables
 * @param {{titulo?: string, personas?: {id: string, nombre: string}[], tags?: {id: string, nombre: string}[], todos?: object[]}} [opciones]
 * `todos`: la lista completa, con lo oculto, si `lista` es solo lo que se ve.
 * Hace falta para que el separador de una raíz oculta siga separando sus
 * grupos (ver separadores.js); de lo oculto no se escribe nada más.
 * @returns {string}
 */
export function exportarMarkdown(lista, { titulo = 'Entregables', personas = [], tags = [], todos = lista } = {}) {
  const { indice, porId, resumen } = derivar(lista);
  const nombre = (id) => escapar(indice.porId.get(id).nombre || '(sin nombre)');
  const nombreDePersona = new Map(personas.map((p) => [p.id, p.nombre]));
  const persona = (id) => escapar(nombreDePersona.get(id) ?? id);
  const nombreDeTag = new Map(tags.map((tag) => [tag.id, tag.nombre]));
  const lineas = [
    `# ${escapar(titulo)}`,
    '',
    '## Resumen',
    '',
    '| | Días confirmados | Hojas no definidas | Ramas con desglose incompleto |',
    '|---|---|---|---|',
    filaResumen('Todo lo pendiente', resumen.total),
    filaResumen('Criticidad Alta', resumen.alta),
    '',
    '## Árbol',
    '',
  ];

  const escribir = (id) => {
    const e = indice.porId.get(id);
    const info = porId.get(id);
    const sangria = '  '.repeat(info.profundidad);
    const partes = [];

    if (info.despriorizado) partes.push('despriorizado');
    if (info.criticidad.valor) {
      const heredada = info.criticidad.origen === 'heredada' ? ' (heredada)' : '';
      partes.push(`criticidad ${ETIQUETAS[info.criticidad.valor]}${heredada}`);
    }
    if (e.urgencia) partes.push(`urgencia ${ETIQUETAS[e.urgencia]}`);
    if (e.fechaTentativa) partes.push(`fecha tentativa ${formatoFecha(e.fechaTentativa)}`);
    if (info.esHoja) {
      // De una hoja hecha se dice lo que se estimó; de las demás, lo que les falta.
      const estimacion = estimacionDe(e);
      const dias = info.hecho ? estimacion : e.dias;
      if (dias === null) partes.push('sin estimar');
      else if (info.pendiente && estimacion !== dias) partes.push(`faltan ${formatoDias(dias)} de ${formatoDias(estimacion)} estimados`);
      else partes.push(formatoDias(dias));
    } else {
      if (e.dias !== null) partes.push(`objetivo ${formatoDias(e.dias)}`);
      partes.push(`suma: ${textoSuma(info.suma)}`);
      if (info.pendiente && info.duracion.dias !== info.suma.confirmados) partes.push(`duración ${formatoDias(info.duracion.dias)}`);
      if (e.desgloseIncompleto) partes.push('desglose incompleto');
    }
    if (e.paralelizable) partes.push('paralelizable');
    if (e.dependeDe.length) partes.push(`depende de: ${e.dependeDe.map(nombre).join(', ')}`);
    if (e.asignados.length) partes.push(`personas: ${e.asignados.map(persona).join(', ')}`);
    if (e.tag !== null) partes.push(`tag: ${escapar(nombreDeTag.get(e.tag) ?? e.tag)}`);

    // Lo despriorizado va tachado: sigue en su sitio, pero ya no se tiene que hacer.
    const tachado = info.despriorizado ? `~~${nombre(id)}~~` : nombre(id);
    const titular = info.esHoja ? tachado : `**${tachado}**`;
    lineas.push(`${sangria}- [${info.hecho ? 'x' : ' '}] ${titular} — ${partes.join(' · ')}`);
    for (const linea of lineasDeNota(e.nota)) lineas.push(`${sangria}  > ${linea}`.trimEnd());
    for (const hijo of indice.hijos.get(id)) escribir(hijo);
  };

  const raices = indice.hijos.get(null);
  if (raices.length === 0) lineas.push('_No hay entregables._');
  // Entre grupos de raíces, una regla horizontal. Va entre líneas en blanco:
  // pegada a la línea de arriba, Markdown leería `---` como un subrayado de título.
  const conBarra = raicesConBarraEncima(todos, raices);
  for (const raiz of raices) {
    if (conBarra.has(raiz)) lineas.push('', '---', '');
    escribir(raiz);
  }

  return `${lineas.join('\n')}\n`;
}
