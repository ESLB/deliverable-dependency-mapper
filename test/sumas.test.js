import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { completar, normalizar, validar } from '../lib/arbol.js';
import { derivar, formatoDias, textoSuma } from '../lib/sumas.js';
import { filtrar, hayFiltro, ordenarParaEmpezar } from '../lib/filtros.js';
import { exportarMarkdown } from '../lib/markdown.js';
import { plazosDe } from '../lib/plazo.js';
import { lineaDeRepaso } from '../lib/repaso.js';

const ejemplo = async () => {
  const texto = await readFile(new URL('../ejemplo/entregables.ejemplo.json', import.meta.url), 'utf8');
  return normalizar(JSON.parse(texto));
};

test('el archivo de ejemplo es válido', async () => {
  assert.deepEqual(validar(await ejemplo()), []);
});

test('sumas: cada rama suma sus hojas pendientes y cuenta las no definidas', async () => {
  const { porId } = derivar((await ejemplo()).entregables);
  assert.deepEqual(porId.get('web').suma, { confirmados: 13, noDefinidas: 1, incompletas: 1, hechos: 2, despriorizados: 5 });
  assert.deepEqual(porId.get('web-contenido').suma, { confirmados: 6, noDefinidas: 0, incompletas: 0, hechos: 2, despriorizados: 5 });
  assert.deepEqual(porId.get('mudanza').suma, { confirmados: 6, noDefinidas: 1, incompletas: 0, hechos: 0, despriorizados: 0 });
  assert.equal(textoSuma(porId.get('web').suma), '13 d confirmados + 1 hoja no definida');
});

test('sumas: los días de un padre son un objetivo y no se suman', () => {
  const lista = [
    { id: 'p', dias: 100 },
    { id: 'h', padre: 'p', dias: 3 },
  ].map(completar);
  assert.equal(derivar(lista).porId.get('p').suma.confirmados, 3);
  assert.equal(derivar(lista).resumen.total.confirmados, 3);
});

test('resumen: total y solo criticidad Alta', async () => {
  const { resumen } = derivar((await ejemplo()).entregables);
  assert.deepEqual(resumen.total, { confirmados: 19, noDefinidas: 3, incompletas: 1, hechos: 2, despriorizados: 5 });
  assert.deepEqual(resumen.alta, { confirmados: 14, noDefinidas: 2, incompletas: 1, hechos: 2, despriorizados: 5 });
});

test('criticidad efectiva: se hereda hacia abajo y un hijo puede subirla', async () => {
  const { porId } = derivar((await ejemplo()).entregables);
  assert.deepEqual(porId.get('web-maqueta').criticidad, { valor: 'alta', origen: 'heredada' });
  assert.deepEqual(porId.get('mudanza-inventario').criticidad, { valor: 'media', origen: 'heredada' });
  assert.deepEqual(porId.get('mudanza-red').criticidad, { valor: 'alta', origen: 'propia' });
  assert.deepEqual(porId.get('mudanza-red-cableado').criticidad, { valor: 'alta', origen: 'heredada' });
});

test('hecho: marcar una rama cubre su subárbol y lo saca de lo pendiente', () => {
  const lista = [
    { id: 'r' },
    { id: 'a', padre: 'r', hecho: true },
    { id: 'a1', padre: 'a', dias: 4 },
    { id: 'a2', padre: 'a' },
    { id: 'b', padre: 'r', dias: 1 },
  ].map(completar);
  const { porId, resumen } = derivar(lista);
  assert.equal(porId.get('a1').motivoHecho, 'heredado');
  assert.equal(porId.get('a2').hecho, true);
  assert.deepEqual(porId.get('r').suma, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 4, despriorizados: 0 });
  assert.deepEqual(resumen.total, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 4, despriorizados: 0 });
});

test('despriorizado: una hoja sale de las sumas, no cuenta como no definida y sigue en su sitio', () => {
  const lista = [
    { id: 'r' },
    { id: 'a', padre: 'r', dias: 4, despriorizado: true },
    { id: 'b', padre: 'r', despriorizado: true },
    { id: 'c', padre: 'r', dias: 1 },
  ].map(completar);
  const { indice, porId, resumen } = derivar(lista);
  assert.deepEqual(indice.hijos.get('r'), ['a', 'b', 'c']);
  assert.equal(porId.get('a').despriorizado, true);
  assert.equal(porId.get('a').motivoDespriorizado, 'propio');
  assert.equal(porId.get('a').hecho, false, 'despriorizado no es hecho');
  assert.equal(porId.get('a').pendiente, false);
  assert.deepEqual(porId.get('r').suma, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 0, despriorizados: 4 });
  assert.deepEqual(resumen.total, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 0, despriorizados: 4 });
  assert.equal(porId.get('r').pendiente, true);
});

test('despriorizado: marcar una rama cubre su subárbol, también lo que ya estaba hecho', () => {
  const lista = [
    { id: 'r', despriorizado: true, desgloseIncompleto: true },
    { id: 'a', padre: 'r', dias: 4 },
    { id: 'b', padre: 'r', dias: 2, hecho: true },
    { id: 'c', padre: 'r' },
    { id: 'otra', dias: 1 },
  ].map(completar);
  const { porId, resumen } = derivar(lista);
  assert.equal(porId.get('a').motivoDespriorizado, 'heredado');
  assert.equal(porId.get('b').hecho, false);
  assert.deepEqual(porId.get('r').suma, { confirmados: 0, noDefinidas: 0, incompletas: 0, hechos: 0, despriorizados: 6 });
  assert.deepEqual(resumen.total, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 0, despriorizados: 6 });
});

test('despriorizado: una rama queda despriorizada si lo están todos sus hijos; con alguno hecho sigue pendiente, por cerrar', () => {
  const lista = (hijos) => [{ id: 'r' }, ...hijos.map((hijo) => ({ padre: 'r', dias: 1, ...hijo }))].map(completar);
  const rama = (hijos) => derivar(lista(hijos)).porId.get('r');
  const conUnoHecho = rama([{ id: 'a', hecho: true }, { id: 'b', despriorizado: true }]);
  assert.equal(conUnoHecho.pendiente, true);
  assert.equal(conUnoHecho.porCerrar, true);
  const conUnoPendiente = rama([{ id: 'a' }, { id: 'b', despriorizado: true }]);
  assert.equal(conUnoPendiente.pendiente, true);
  assert.equal(conUnoPendiente.porCerrar, false);
  const todosDespriorizados = rama([{ id: 'a', despriorizado: true }, { id: 'b', despriorizado: true }]);
  assert.equal(todosDespriorizados.motivoDespriorizado, 'hijos');
  assert.equal(todosDespriorizados.porCerrar, false);
});

test('despriorizado: una dependencia despriorizada deja de bloquear', () => {
  const lista = (despriorizado) =>
    [
      { id: 'previo', dias: 1, despriorizado },
      { id: 'hoja', dias: 2, dependeDe: ['previo'] },
    ].map(completar);
  assert.equal(derivar(lista(false)).porId.get('hoja').bloqueado, true);
  const { porId } = derivar(lista(true));
  assert.equal(porId.get('hoja').bloqueado, false);
  assert.deepEqual(porId.get('hoja').bloqueadoPor, []);
  assert.deepEqual(porId.get('previo').bloquea, []);
  assert.deepEqual([...filtrar(derivar(lista(true)), { filtro: 'para-empezar' }).coincidencias], ['hoja'], 'lo despriorizado tampoco está para empezar');
});

test('hecho: una rama con todos sus hijos hechos sigue pendiente hasta que se marca', () => {
  const lista = (rama = {}) =>
    [
      { id: 'r', ...rama },
      { id: 'a', padre: 'r', dias: 1, hecho: true },
      { id: 'b', padre: 'r', dias: 2, hecho: true },
      { id: 'despues', dias: 4, dependeDe: ['r'] },
    ].map(completar);

  const sinMarcar = derivar(lista());
  const r = sinMarcar.porId.get('r');
  assert.equal(r.hecho, false);
  assert.equal(r.pendiente, true);
  assert.equal(r.porCerrar, true, 'no le queda nada debajo: solo falta marcarla');
  assert.deepEqual(r.suma, { confirmados: 0, noDefinidas: 0, incompletas: 0, hechos: 3, despriorizados: 0 });
  assert.equal(sinMarcar.porId.get('despues').bloqueado, true, 'lo que la espera sigue bloqueado');
  assert.ok(filtrar(sinMarcar, { soloPendientes: true }).coincidencias.has('r'), '«Solo pendientes» la sigue mostrando');

  const marcada = derivar(lista({ hecho: true }));
  assert.equal(marcada.porId.get('r').motivoHecho, 'propio');
  assert.equal(marcada.porId.get('r').porCerrar, false);
  assert.equal(marcada.porId.get('despues').bloqueado, false);
  assert.ok(!filtrar(marcada, { soloPendientes: true }).coincidencias.has('r'));

  const incompleta = derivar(lista({ desgloseIncompleto: true }));
  assert.equal(incompleta.porId.get('r').pendiente, true);
  assert.equal(incompleta.porId.get('r').porCerrar, false, 'todavía pueden aparecer hojas');
  assert.equal(incompleta.resumen.total.incompletas, 1);

  const conPendiente = derivar([{ id: 'r' }, { id: 'a', padre: 'r', hecho: true }, { id: 'b', padre: 'r' }].map(completar));
  assert.equal(conPendiente.porId.get('r').porCerrar, false);
  assert.equal(conPendiente.porId.get('b').porCerrar, false, 'una hoja nunca está por cerrar');
});

test('bloqueos: una dependencia bloquea hasta que está hecha y el bloqueo baja a los hijos', () => {
  const lista = (previoHecho) =>
    [
      { id: 'previo', dias: 1, hecho: previoHecho },
      { id: 'rama', dependeDe: ['previo'] },
      { id: 'hoja', padre: 'rama', dias: 2 },
    ].map(completar);

  const pendiente = derivar(lista(false)).porId;
  assert.deepEqual(pendiente.get('rama').bloqueadoPor, ['previo']);
  assert.equal(pendiente.get('rama').bloqueado, true);
  assert.deepEqual(pendiente.get('hoja').bloqueoHeredado, ['previo']);
  assert.equal(pendiente.get('hoja').bloqueado, true);
  assert.deepEqual(pendiente.get('previo').bloquea, ['rama']);

  const resuelto = derivar(lista(true)).porId;
  assert.equal(resuelto.get('rama').bloqueado, false);
  assert.equal(resuelto.get('hoja').bloqueado, false);
  assert.deepEqual(resuelto.get('previo').bloquea, []);
});

test('formato de días: enteros y decimales con coma', () => {
  assert.equal(formatoDias(34), '34 d');
  assert.equal(formatoDias(2.5), '2,5 d');
  assert.equal(formatoDias(0.1 + 0.2), '0,3 d');
  assert.equal(textoSuma({ confirmados: 34, noDefinidas: 3 }), '34 d confirmados + 3 hojas no definidas');
  assert.equal(textoSuma({ confirmados: 5, noDefinidas: 0 }), '5 d confirmados');
});

test('filtros: criticidad Alta y por definir, con los ancestros como contexto', async () => {
  const derivados = derivar((await ejemplo()).entregables);

  const todos = filtrar(derivados, { filtro: 'todos' });
  assert.equal(todos.visibles.size, 16);

  const alta = filtrar(derivados, { filtro: 'alta' });
  assert.ok(alta.coincidencias.has('mudanza-red-cableado'));
  assert.ok(!alta.coincidencias.has('mudanza'), 'la raíz es Media');
  assert.ok(alta.visibles.has('mudanza'), 'pero se muestra como contexto');
  assert.ok(!alta.visibles.has('boletin'));

  const porDefinir = filtrar(derivados, { filtro: 'por-definir' });
  assert.deepEqual([...porDefinir.coincidencias].sort(), ['boletin', 'mudanza-red-cableado', 'web', 'web-estilos']);
  assert.ok(porDefinir.visibles.has('mudanza-red'));

  const pendientes = filtrar(derivados, { filtro: 'todos', soloPendientes: true });
  assert.ok(!pendientes.visibles.has('web-fotos'), 'está hecha');
  assert.ok(!pendientes.visibles.has('web-video'), 'está despriorizada');
  assert.equal(pendientes.visibles.size, 14);
});

test('filtros: «para empezar» deja las hojas pendientes que no esperan a nada', async () => {
  const derivados = derivar((await ejemplo()).entregables);
  const { coincidencias, visibles } = filtrar(derivados, { filtro: 'para-empezar' });
  assert.deepEqual([...coincidencias].sort(), ['boletin', 'mudanza-inventario', 'mudanza-red-proveedor', 'web-maqueta', 'web-textos']);
  assert.ok(!coincidencias.has('web-fotos'), 'ya está hecha');
  assert.ok(!coincidencias.has('web-estilos'), 'espera a la maqueta');
  assert.ok(!coincidencias.has('web-publicacion'), 'espera a dos ramas');
  assert.ok(visibles.has('mudanza-red'), 'los ancestros se muestran como contexto');
});

test('filtros: «para empezar» también descarta las hojas bloqueadas por lo que espera un ancestro', () => {
  const lista = [
    { id: 'previo', dias: 1 },
    { id: 'rama', dependeDe: ['previo'] },
    { id: 'hoja', padre: 'rama', dias: 2 },
  ].map(completar);
  assert.deepEqual([...filtrar(derivar(lista), { filtro: 'para-empezar' }).coincidencias], ['previo']);
});

test('filtros: el orden de «para empezar» es urgencia, luego criticidad efectiva, luego el del árbol', async () => {
  const derivados = derivar((await ejemplo()).entregables);
  const { coincidencias } = filtrar(derivados, { filtro: 'para-empezar' });
  assert.deepEqual(ordenarParaEmpezar(derivados, coincidencias), [
    'web-maqueta', // urgencia Alta
    'web-textos', // urgencia Media, criticidad Alta heredada
    'mudanza-red-proveedor', // urgencia Media, criticidad Alta heredada: va después por el orden del árbol
    'mudanza-inventario', // urgencia Baja, criticidad Media
    'boletin', // urgencia Baja, criticidad Baja
  ]);

  const sinUrgencia = [
    { id: 'a', criticidad: 'alta', dias: 1 },
    { id: 'b', criticidad: 'baja', urgencia: 'baja', dias: 1 },
  ].map(completar);
  assert.deepEqual(ordenarParaEmpezar(derivar(sinUrgencia), ['a', 'b']), ['b', 'a'], 'sin urgencia va después de cualquier urgencia');
});

test('búsqueda: por nombre, sin distinguir mayúsculas ni tildes, y todas las palabras', async () => {
  const derivados = derivar((await ejemplo()).entregables);
  const buscar = (busqueda, opciones) => filtrar(derivados, { busqueda, ...opciones });

  assert.deepEqual([...buscar('PUBLICACION').coincidencias], ['web-publicacion']);
  assert.deepEqual([...buscar('  guia   estilos ').coincidencias], ['web-estilos']);
  assert.deepEqual([...buscar('estilos guía').coincidencias], ['web-estilos'], 'el orden de las palabras no importa');
  assert.equal(buscar('guía mudanza').coincidencias.size, 0, 'tienen que estar todas las palabras');
  assert.equal(buscar('   ').visibles.size, 16, 'una búsqueda vacía no filtra');

  const { visibles } = buscar('cableado');
  assert.deepEqual([...visibles].sort(), ['mudanza', 'mudanza-red', 'mudanza-red-cableado'], 'con sus ancestros como contexto');
});

test('búsqueda: se suma al filtro y a «solo pendientes»', async () => {
  const derivados = derivar((await ejemplo()).entregables);
  assert.deepEqual([...filtrar(derivados, { filtro: 'para-empezar', busqueda: 'equipo' }).coincidencias], ['mudanza-inventario']);
  assert.deepEqual([...filtrar(derivados, { busqueda: 'equipo' }).coincidencias].sort(), ['mudanza-inventario', 'web-fotos']);
  assert.deepEqual([...filtrar(derivados, { busqueda: 'equipo', soloPendientes: true }).coincidencias], ['mudanza-inventario']);
});

test('hayFiltro: hay algo puesto con un filtro o con una búsqueda que no esté vacía', () => {
  assert.equal(hayFiltro({ filtro: 'todos', busqueda: '' }), false);
  assert.equal(hayFiltro({ filtro: 'todos', busqueda: '  ' }), false);
  assert.equal(hayFiltro({ filtro: 'alta', busqueda: '' }), true);
  assert.equal(hayFiltro({ filtro: 'todos', busqueda: 'web' }), true);
});

test('personas: cada entregable separa las asignadas a él de las que solo están en lo que cuelga', async () => {
  const { porId } = derivar((await ejemplo()).entregables);
  assert.deepEqual(porId.get('web-estilos').personas, { propias: ['ana', 'luis'], deAbajo: [] });
  assert.deepEqual(porId.get('web-contenido').personas, { propias: ['marta'], deAbajo: ['luis'] }, 'Marta está en la rama y en una hoja: cuenta como propia');
  assert.deepEqual(porId.get('web-diseno').personas, { propias: [], deAbajo: ['ana', 'luis'] });
  assert.deepEqual(porId.get('web').personas, { propias: [], deAbajo: ['marta', 'luis', 'ana'] }, 'sube desde todos los niveles, sin repetir');
  assert.deepEqual(porId.get('boletin').personas, { propias: [], deAbajo: [] });
});

test('filtros: por persona cuenta solo a quien está asignado al propio entregable, y se suma a lo demás', async () => {
  const derivados = derivar((await ejemplo()).entregables);
  const deAna = filtrar(derivados, { persona: 'ana' });
  assert.deepEqual([...deAna.coincidencias], ['web-maqueta', 'web-estilos', 'mudanza-red-proveedor']);
  assert.ok(deAna.visibles.has('web-diseno') && !deAna.coincidencias.has('web-diseno'), 'la rama se ve solo como contexto');
  assert.deepEqual([...filtrar(derivados, { persona: 'marta' }).coincidencias], ['web-contenido', 'web-textos'], 'también vale estar en una rama');
  assert.deepEqual([...filtrar(derivados, { persona: 'ana', filtro: 'para-empezar' }).coincidencias], ['web-maqueta', 'mudanza-red-proveedor']);
  assert.deepEqual([...filtrar(derivados, { persona: 'ana', busqueda: 'guia' }).coincidencias], ['web-estilos']);
  assert.equal(filtrar(derivados, { persona: 'nadie' }).visibles.size, 0);
  assert.equal(hayFiltro({ persona: 'ana' }), true);
});

test('markdown: exporta resumen y árbol con casillas, herencia, sumas, dependencias, personas, fechas y notas', async () => {
  const { entregables, personas } = await ejemplo();
  const md = exportarMarkdown(entregables, { personas });
  assert.match(md, /^# Entregables\n/);
  assert.match(md, /\| Todo lo pendiente \| 19 d \| 3 \| 1 \|/);
  assert.match(md, /\| Criticidad Alta \| 14 d \| 2 \| 1 \|/);
  assert.ok(
    md.includes(
      '- [ ] **Renovación del sitio web** — criticidad Alta · urgencia Media · fecha tentativa 31 mar 2027 6pm · objetivo 30 d · suma: 13 d confirmados + 1 hoja no definida · duración 9 d · desglose incompleto',
    ),
  );
  assert.ok(md.includes('  > Datos inventados para probar la herramienta.'));
  assert.ok(md.includes('    - [x] Sesión de fotos del equipo — criticidad Alta (heredada) · urgencia Baja · 2 d · personas: Luis'));
  assert.ok(md.includes('    - [ ] Guía de estilos — criticidad Alta (heredada) · urgencia Media · sin estimar · depende de: Maqueta de la portada · personas: Ana, Luis'));
  assert.ok(md.includes('  - [ ] **Contenido** — criticidad Alta (heredada) · urgencia Media · suma: 6 d confirmados · personas: Marta'));
  assert.ok(exportarMarkdown(entregables).includes('· personas: ana, luis'), 'sin la lista de personas escribe sus ids');
  assert.ok(md.includes('- [ ] Boletín interno — criticidad Baja · urgencia Baja · sin estimar'));
  assert.ok(md.includes('    - [ ] Maqueta de la portada — criticidad Alta (heredada) · urgencia Alta · fecha tentativa 8 ene 2027 9am · 4 d · paralelizable · personas: Ana'));
  assert.ok(
    md.includes('    - [ ] Reescribir los textos de las páginas principales — criticidad Alta (heredada) · urgencia Media · fecha tentativa 15 ene 2027 2pm · faltan 6 d de 8 d estimados · paralelizable · personas: Marta'),
    'una hoja a la que le falta otra cosa que lo estimado dice las dos',
  );
  assert.ok(md.includes('    - [ ] ~~Vídeo de presentación~~ — despriorizado · criticidad Alta (heredada) · urgencia Baja · 5 d'), 'lo despriorizado va tachado');
});

test('markdown: la nota conserva la negrita y las viñetas, y escapa lo demás', async () => {
  const { entregables } = await ejemplo();
  const md = exportarMarkdown(entregables);
  assert.ok(
    md.includes(
      [
        '    > **Antes de publicar:**',
        '    >',
        '    > - Redirigir las direcciones antiguas.',
        '    > - Avisar a soporte:',
        '    >   - con **dos días** de margen.',
        '    >',
        '    > Se publica fuera del horario de oficina.',
      ].join('\n'),
    ),
  );
  const suelta = exportarMarkdown([completar({ id: 'a', nombre: 'A', nota: 'Un *asterisco* suelto y **negrita [1]**' })]);
  assert.ok(suelta.includes('  > Un \\*asterisco\\* suelto y **negrita \\[1\\]**'));
});

test('markdown: árbol vacío y caracteres especiales', () => {
  assert.match(exportarMarkdown([]), /_No hay entregables\._/);
  const md = exportarMarkdown([completar({ id: 'a', nombre: 'Informe *final* [v2]', dias: 1 })]);
  assert.ok(md.includes('Informe \\*final\\* \\[v2\\]'));
});

test('markdown: una hoja hecha dice lo que se estimó, y una rama su duración cuando no es la suma', () => {
  const md = exportarMarkdown(
    [
      { id: 'p', nombre: 'P' },
      { id: 'a', padre: 'p', nombre: 'A', dias: 1, estimacionInicial: 5, hecho: true },
      { id: 'b', padre: 'p', nombre: 'B', dias: 3, paralelizable: true },
      { id: 'c', padre: 'p', nombre: 'C', dias: 2, paralelizable: true },
      { id: 'q', nombre: 'Q' },
      { id: 'd', padre: 'q', nombre: 'D', dias: 2 },
    ].map(completar),
  );
  assert.ok(md.includes('  - [x] A — 5 d'));
  assert.ok(md.includes('- [ ] **P** — suma: 5 d confirmados · duración 3 d'));
  assert.ok(md.includes('  - [ ] B — 3 d · paralelizable'));
  assert.ok(md.includes('- [ ] **Q** — suma: 2 d confirmados\n'), 'sin nada en paralelo no repite la suma');
});

test('ejemplo: duración, plazos y cambios desde el último repaso', async () => {
  const doc = await ejemplo();
  const derivados = derivar(doc.entregables);
  assert.deepEqual(derivados.porId.get('web').duracion, { enFila: 3, enParalelo: 6, dias: 9 });
  assert.deepEqual(derivados.porId.get('mudanza').duracion, { enFila: 3, enParalelo: 2, dias: 5 });
  // Las dos primeras raíces son paralelizables: de ellas cuenta la más larga, y el boletín no tiene días.
  assert.deepEqual(derivados.resumen.duracion, { enFila: 0, enParalelo: 9, dias: 9 });
  assert.deepEqual(lineaDeRepaso(doc, '2026-12-10T10:00', derivados), {
    fecha: '2026-12-10T10:00',
    faltan: 19,
    sinDefinir: 3,
    hechos: 2,
    despriorizados: 5,
    avance: 2,
    reestimacion: 0,
    alcance: 0,
  });
  const plazos = plazosDe(derivados, '2026-12-10T10:00');
  assert.deepEqual([...plazos.keys()], ['web', 'web-textos', 'web-maqueta']);
  assert.equal(plazos.get('web-maqueta').estado, 'llega');
  assert.equal(plazos.get('web').estado, 'por-definir');
  assert.equal(plazosDe(derivados, '2027-01-05T09:00').get('web-maqueta').estado, 'no-llega', 'el martes 5 a las 9am quedan 3 días hábiles para 4 d');
});
