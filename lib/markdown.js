// Exportación del árbol completo a Markdown. Módulo puro.

import { ETIQUETAS } from './reglas.js';
import { derivar, formatoDias, textoSuma } from './sumas.js';

const escapar = (texto) => texto.replace(/([\\`*_[\]<>|])/g, '\\$1');

function filaResumen(titulo, suma) {
  return `| ${titulo} | ${formatoDias(suma.confirmados)} | ${suma.noDefinidas} | ${suma.incompletas} |`;
}

/**
 * @param {object[]} lista entregables
 * @param {{titulo?: string, personas?: {id: string, nombre: string}[]}} [opciones]
 * @returns {string}
 */
export function exportarMarkdown(lista, { titulo = 'Entregables', personas = [] } = {}) {
  const { indice, porId, resumen } = derivar(lista);
  const nombre = (id) => escapar(indice.porId.get(id).nombre || '(sin nombre)');
  const nombreDePersona = new Map(personas.map((p) => [p.id, p.nombre]));
  const persona = (id) => escapar(nombreDePersona.get(id) ?? id);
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

    if (info.criticidad.valor) {
      const heredada = info.criticidad.origen === 'heredada' ? ' (heredada)' : '';
      partes.push(`criticidad ${ETIQUETAS[info.criticidad.valor]}${heredada}`);
    }
    if (e.urgencia) partes.push(`urgencia ${ETIQUETAS[e.urgencia]}`);
    if (info.esHoja) {
      partes.push(e.dias === null ? 'sin estimar' : formatoDias(e.dias));
    } else {
      if (e.dias !== null) partes.push(`objetivo ${formatoDias(e.dias)}`);
      partes.push(`suma: ${textoSuma(info.suma)}`);
      if (e.desgloseIncompleto) partes.push('desglose incompleto');
    }
    if (e.dependeDe.length) partes.push(`depende de: ${e.dependeDe.map(nombre).join(', ')}`);
    if (e.asignados.length) partes.push(`personas: ${e.asignados.map(persona).join(', ')}`);

    const titular = info.esHoja ? nombre(id) : `**${nombre(id)}**`;
    lineas.push(`${sangria}- [${info.hecho ? 'x' : ' '}] ${titular} — ${partes.join(' · ')}`);
    if (e.nota.trim()) {
      for (const linea of e.nota.trim().split('\n')) lineas.push(`${sangria}  > ${escapar(linea)}`.trimEnd());
    }
    for (const hijo of indice.hijos.get(id)) escribir(hijo);
  };

  const raices = indice.hijos.get(null);
  if (raices.length === 0) lineas.push('_No hay entregables._');
  for (const raiz of raices) escribir(raiz);

  return `${lineas.join('\n')}\n`;
}
