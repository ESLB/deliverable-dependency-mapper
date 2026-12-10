import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { completar, normalizar, validar } from '../lib/arbol.js';
import { derivar, formatoDias, textoSuma } from '../lib/sumas.js';
import { filtrar } from '../lib/filtros.js';
import { exportarMarkdown } from '../lib/markdown.js';

const ejemplo = async () => {
  const texto = await readFile(new URL('../ejemplo/entregables.ejemplo.json', import.meta.url), 'utf8');
  return normalizar(JSON.parse(texto));
};

test('el archivo de ejemplo es válido', async () => {
  assert.deepEqual(validar(await ejemplo()), []);
});

test('sumas: cada rama suma sus hojas pendientes y cuenta las no definidas', async () => {
  const { porId } = derivar((await ejemplo()).entregables);
  assert.deepEqual(porId.get('web').suma, { confirmados: 13, noDefinidas: 1, incompletas: 1, hechos: 2 });
  assert.deepEqual(porId.get('web-contenido').suma, { confirmados: 6, noDefinidas: 0, incompletas: 0, hechos: 2 });
  assert.deepEqual(porId.get('mudanza').suma, { confirmados: 6, noDefinidas: 1, incompletas: 0, hechos: 0 });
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
  assert.deepEqual(resumen.total, { confirmados: 19, noDefinidas: 3, incompletas: 1, hechos: 2 });
  assert.deepEqual(resumen.alta, { confirmados: 14, noDefinidas: 2, incompletas: 1, hechos: 2 });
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
  assert.deepEqual(porId.get('r').suma, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 4 });
  assert.deepEqual(resumen.total, { confirmados: 1, noDefinidas: 0, incompletas: 0, hechos: 4 });
});

test('hecho: una rama queda hecha cuando lo están todos sus hijos, salvo desglose incompleto', () => {
  const lista = (desgloseIncompleto) =>
    [
      { id: 'r', desgloseIncompleto },
      { id: 'a', padre: 'r', dias: 1, hecho: true },
      { id: 'b', padre: 'r', dias: 2, hecho: true },
    ].map(completar);
  assert.equal(derivar(lista(false)).porId.get('r').motivoHecho, 'hijos');
  const incompleta = derivar(lista(true));
  assert.equal(incompleta.porId.get('r').hecho, false);
  assert.equal(incompleta.resumen.total.incompletas, 1);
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
  assert.equal(todos.visibles.size, 15);

  const alta = filtrar(derivados, { filtro: 'alta' });
  assert.ok(alta.coincidencias.has('mudanza-red-cableado'));
  assert.ok(!alta.coincidencias.has('mudanza'), 'la raíz es Media');
  assert.ok(alta.visibles.has('mudanza'), 'pero se muestra como contexto');
  assert.ok(!alta.visibles.has('boletin'));

  const porDefinir = filtrar(derivados, { filtro: 'por-definir' });
  assert.deepEqual([...porDefinir.coincidencias].sort(), ['boletin', 'mudanza-red-cableado', 'web', 'web-estilos']);
  assert.ok(porDefinir.visibles.has('mudanza-red'));

  const sinHechos = filtrar(derivados, { filtro: 'todos', ocultarHechos: true });
  assert.ok(!sinHechos.visibles.has('web-fotos'));
  assert.equal(sinHechos.visibles.size, 14);
});

test('markdown: exporta resumen y árbol con casillas, herencia, sumas, dependencias y notas', async () => {
  const md = exportarMarkdown((await ejemplo()).entregables);
  assert.match(md, /^# Entregables\n/);
  assert.match(md, /\| Todo lo pendiente \| 19 d \| 3 \| 1 \|/);
  assert.match(md, /\| Criticidad Alta \| 14 d \| 2 \| 1 \|/);
  assert.ok(
    md.includes(
      '- [ ] **Renovación del sitio web** — criticidad Alta · urgencia Media · objetivo 30 d · suma: 13 d confirmados + 1 hoja no definida · desglose incompleto',
    ),
  );
  assert.ok(md.includes('  > Datos inventados para probar la herramienta.'));
  assert.ok(md.includes('    - [x] Sesión de fotos del equipo — criticidad Alta (heredada) · urgencia Baja · 2 d'));
  assert.ok(md.includes('    - [ ] Guía de estilos — criticidad Alta (heredada) · urgencia Media · sin estimar · depende de: Maqueta de la portada'));
  assert.ok(md.includes('- [ ] Boletín interno — criticidad Baja · urgencia Baja · sin estimar'));
});

test('markdown: árbol vacío y caracteres especiales', () => {
  assert.match(exportarMarkdown([]), /_No hay entregables\._/);
  const md = exportarMarkdown([completar({ id: 'a', nombre: 'Informe *final* [v2]', dias: 1 })]);
  assert.ok(md.includes('Informe \\*final\\* \\[v2\\]'));
});
