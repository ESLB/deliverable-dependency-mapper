// Copias del día del archivo de datos. El reloj se inyecta para simular el paso
// de los días; todo ocurre en carpetas temporales.

import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { crearAlmacen } from '../servidor/almacen.js';

let carpeta;
let rutaDatos;
let carpetaDeCopias;

beforeEach(async () => {
  carpeta = await mkdtemp(path.join(os.tmpdir(), 'entregables-almacen-'));
  rutaDatos = path.join(carpeta, 'entregables.json');
  carpetaDeCopias = path.join(carpeta, 'copias');
});

afterEach(async () => {
  await rm(carpeta, { recursive: true, force: true });
});

/** Un reloj que se mueve a mano. El mes de `Date` empieza en 0. */
function reloj(anio, mes, dia, hora = 10) {
  let actual = new Date(anio, mes - 1, dia, hora);
  return {
    ahora: () => actual,
    ir: (a, m, d, h = 10) => {
      actual = new Date(a, m - 1, d, h);
    },
  };
}

/** Guarda sobre la revisión actual con un entregable de nombre `nombre`. */
async function guardarCon(almacen, nombre) {
  const { doc } = await almacen.leer();
  const resultado = await almacen.guardar({ ...doc, entregables: [{ id: 'a', nombre }] });
  assert.equal(resultado.ok, true, JSON.stringify(resultado));
  return resultado;
}

const copias = async () => (await readdir(carpetaDeCopias)).sort();
const leerCopia = (nombre) => readFile(path.join(carpetaDeCopias, nombre), 'utf8');

test('el primer guardado de la vida no copia nada: no hay archivo previo', async () => {
  const { ahora } = reloj(2026, 12, 12);
  const almacen = crearAlmacen(rutaDatos, { ahora });
  await guardarCon(almacen, 'primero');
  assert.deepEqual(await readdir(carpeta), ['entregables.json']);
});

test('el primer guardado del día copia el archivo tal como estaba; los siguientes no', async () => {
  // Un archivo escrito a mano, con formato propio, para ver que se copia byte a byte.
  const original = '{"version":1,"revision":4,"entregables":[{"id":"a","nombre":"antes"}]}';
  await writeFile(rutaDatos, original);
  const { ahora } = reloj(2026, 12, 12, 9);
  const almacen = crearAlmacen(rutaDatos, { ahora });

  await guardarCon(almacen, 'durante');
  assert.deepEqual(await copias(), ['entregables-2026-12-12.json']);
  assert.equal(await leerCopia('entregables-2026-12-12.json'), original);

  await guardarCon(almacen, 'después');
  assert.deepEqual(await copias(), ['entregables-2026-12-12.json']);
  assert.equal(await leerCopia('entregables-2026-12-12.json'), original);
  assert.equal(JSON.parse(await readFile(rutaDatos, 'utf8')).entregables[0].nombre, 'después');
});

test('al día siguiente se copia otra vez, con el estado al empezar ese día', async () => {
  await writeFile(rutaDatos, JSON.stringify({ version: 1, revision: 0, entregables: [] }));
  const r = reloj(2026, 12, 12, 23);
  const almacen = crearAlmacen(rutaDatos, { ahora: r.ahora });
  await guardarCon(almacen, 'lunes');

  // Pasada la medianoche local ya es otro día.
  r.ir(2026, 12, 13, 0);
  await guardarCon(almacen, 'martes');

  assert.deepEqual(await copias(), ['entregables-2026-12-12.json', 'entregables-2026-12-13.json']);
  const delMartes = JSON.parse(await leerCopia('entregables-2026-12-13.json'));
  assert.equal(delMartes.entregables[0].nombre, 'lunes');
});

test('una copia de ese día que ya existe no se toca, aunque el servidor se haya reiniciado', async () => {
  await writeFile(rutaDatos, JSON.stringify({ version: 1, revision: 0, entregables: [] }));
  await mkdir(carpetaDeCopias);
  await writeFile(path.join(carpetaDeCopias, 'entregables-2026-12-12.json'), 'la de esta mañana');

  const almacen = crearAlmacen(rutaDatos, { ahora: reloj(2026, 12, 12, 15).ahora });
  await guardarCon(almacen, 'tarde');
  assert.equal(await leerCopia('entregables-2026-12-12.json'), 'la de esta mañana');
});

test('se conservan las 30 copias más recientes y no se borra nada ajeno al patrón', async () => {
  await writeFile(rutaDatos, JSON.stringify({ version: 1, revision: 0, entregables: [] }));
  await mkdir(carpetaDeCopias);
  // 31 copias viejas: 2026-10-01 … 2026-10-31.
  for (let dia = 1; dia <= 31; dia += 1) {
    await writeFile(path.join(carpetaDeCopias, `entregables-2026-10-${String(dia).padStart(2, '0')}.json`), 'vieja');
  }
  const ajenos = [
    'notas.txt',
    'entregables-2026-01-01.json.bak',
    'entregables-2026-01-01.JSON',
    'otro-2026-01-01.json',
    'entregables-26-01-01.json',
    'xentregables-2026-01-01.json',
    'entregables-2026-01-01-manual.json',
  ];
  for (const nombre of ajenos) await writeFile(path.join(carpetaDeCopias, nombre), 'mío');
  // Una carpeta con nombre de copia tampoco se toca.
  await mkdir(path.join(carpetaDeCopias, 'entregables-2000-01-01.json'));

  const almacen = crearAlmacen(rutaDatos, { ahora: reloj(2026, 12, 12).ahora });
  await guardarCon(almacen, 'hoy');

  const quedan = await copias();
  const deCopia = quedan.filter((n) => /^entregables-2026-\d\d-\d\d\.json$/.test(n));
  assert.equal(deCopia.length, 30);
  assert.equal(deCopia[0], 'entregables-2026-10-03.json');
  assert.equal(deCopia.at(-1), 'entregables-2026-12-12.json');
  for (const nombre of [...ajenos, 'entregables-2000-01-01.json']) assert.ok(quedan.includes(nombre), `borró ${nombre}`);
});

test('si la copia falla se avisa por consola y el guardado sigue', async (t) => {
  await writeFile(rutaDatos, JSON.stringify({ version: 1, revision: 0, entregables: [] }));
  // Un archivo donde debería ir la carpeta de copias: no se puede crear.
  await writeFile(carpetaDeCopias, 'estorbo');
  const avisos = t.mock.method(console, 'warn', () => {});

  const almacen = crearAlmacen(rutaDatos, { ahora: reloj(2026, 12, 12).ahora });
  const resultado = await guardarCon(almacen, 'guardado igual');
  assert.equal(resultado.revision, 1);
  assert.equal(JSON.parse(await readFile(rutaDatos, 'utf8')).entregables[0].nombre, 'guardado igual');
  assert.equal(avisos.mock.callCount(), 1);
  assert.match(avisos.mock.calls[0].arguments[0], /copia del día/);
  assert.equal(await readFile(carpetaDeCopias, 'utf8'), 'estorbo');
  assert.deepEqual((await readdir(carpeta)).sort(), ['copias', 'entregables.json']);
});

test('un archivo dañado no se copia ni se toca', async () => {
  const roto = '{ "version": 1, "entregables": [ ';
  await writeFile(rutaDatos, roto);
  const almacen = crearAlmacen(rutaDatos, { ahora: reloj(2026, 12, 12).ahora });
  const resultado = await almacen.guardar({ version: 1, revision: 0, entregables: [] });
  assert.equal(resultado.motivo, 'danado');
  assert.equal(await readFile(rutaDatos, 'utf8'), roto);
  assert.deepEqual(await readdir(carpeta), ['entregables.json']);
});

test('un guardado rechazado no gasta la copia del día', async () => {
  await writeFile(rutaDatos, JSON.stringify({ version: 1, revision: 3, entregables: [] }));
  const almacen = crearAlmacen(rutaDatos, { ahora: reloj(2026, 12, 12).ahora });
  const conflicto = await almacen.guardar({ version: 1, revision: 0, entregables: [] });
  assert.equal(conflicto.motivo, 'conflicto');
  assert.deepEqual(await readdir(carpeta), ['entregables.json']);
});

test('el nombre de la copia sale del nombre del archivo de datos', async () => {
  rutaDatos = path.join(carpeta, 'trabajo.datos.json');
  await writeFile(rutaDatos, JSON.stringify({ version: 1, revision: 0, entregables: [] }));
  const almacen = crearAlmacen(rutaDatos, { ahora: reloj(2027, 1, 5).ahora });
  await guardarCon(almacen, 'x');
  assert.deepEqual(await copias(), ['trabajo.datos-2027-01-05.json']);
});
