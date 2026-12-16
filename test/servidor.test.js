import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { crearServidor } from '../servidor/app.js';

let carpeta;
let rutaDatos;
let servidor;
let base;

before(async () => {
  carpeta = await mkdtemp(path.join(os.tmpdir(), 'entregables-'));
  rutaDatos = path.join(carpeta, 'datos', 'entregables.json');
  servidor = crearServidor({ rutaDatos });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await rm(carpeta, { recursive: true, force: true });
});

const leer = async () => (await fetch(`${base}/api/datos`)).json();

const guardar = (doc, cabeceras = {}) =>
  fetch(`${base}/api/datos`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...cabeceras },
    body: JSON.stringify(doc),
  });

/** Petición con cabeceras que `fetch` no deja fijar, como Host. */
const cruda = (ruta, cabeceras) =>
  new Promise((resolve, reject) => {
    const { port } = servidor.address();
    const req = http.request({ host: '127.0.0.1', port, path: ruta, headers: cabeceras }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });

const entregable = (id, extra = {}) => ({ id, nombre: id.toUpperCase(), ...extra });

test('sin archivo de datos empieza vacío y no crea nada hasta guardar', async () => {
  const respuesta = await leer();
  assert.equal(respuesta.ok, true);
  assert.deepEqual(respuesta.doc, { version: 1, revision: 0, personas: [], tags: [], focos: [{ id: 'foco', nombre: 'Foco', orden: [] }], feriados: [], entregables: [], repasos: [], fotoDeRepaso: null });
  await assert.rejects(readFile(rutaDatos), { code: 'ENOENT' });
});

test('guardar escribe el archivo, sube la revisión y no deja temporales', async () => {
  const respuesta = await guardar({ version: 1, revision: 0, entregables: [entregable('a', { dias: 3 })] });
  assert.equal(respuesta.status, 200);
  const { ok, revision } = await respuesta.json();
  assert.deepEqual({ ok, revision }, { ok: true, revision: 1 });

  const enDisco = JSON.parse(await readFile(rutaDatos, 'utf8'));
  assert.equal(enDisco.revision, 1);
  assert.equal(enDisco.entregables[0].dias, 3);
  assert.deepEqual(await readdir(path.dirname(rutaDatos)), ['entregables.json']);
  assert.equal((await leer()).doc.revision, 1);
});

test('una revisión vieja se rechaza como conflicto y no se escribe', async () => {
  const respuesta = await guardar({ version: 1, revision: 0, entregables: [] });
  assert.equal(respuesta.status, 409);
  assert.equal((await respuesta.json()).motivo, 'conflicto');
  assert.equal((await leer()).doc.entregables.length, 1);
});

test('datos inválidos se rechazan y no se escriben', async () => {
  const respuesta = await guardar({ version: 1, revision: 1, entregables: [entregable('a', { padre: 'no-existe' })] });
  assert.equal(respuesta.status, 422);
  assert.equal((await respuesta.json()).motivo, 'invalido');
  assert.equal((await leer()).doc.entregables[0].padre, null);
});

test('una edición a mano del archivo se detecta antes de pisarla', async () => {
  const { doc, huella } = await leer();
  const editado = { ...doc, entregables: [...doc.entregables, entregable('manual')] };
  await writeFile(rutaDatos, JSON.stringify(editado));
  // Otra pestaña lee el archivo ya editado: la primera tampoco puede guardar.
  const recargado = await leer();

  const respuesta = await guardar(doc, { 'If-Match': huella });
  assert.equal(respuesta.status, 409);
  assert.equal(JSON.parse(await readFile(rutaDatos, 'utf8')).entregables.length, 2);

  assert.equal(recargado.doc.entregables.length, 2);
  assert.equal((await guardar(recargado.doc, { 'If-Match': recargado.huella })).status, 200);
});

test('un archivo dañado se avisa y no se sobrescribe', async () => {
  const roto = '{ "version": 1, "entregables": [ { "id": "a", ';
  await writeFile(rutaDatos, roto);

  const respuesta = await leer();
  assert.equal(respuesta.ok, false);
  assert.equal(respuesta.motivo, 'danado');
  assert.equal(respuesta.ruta, rutaDatos);

  const intento = await guardar({ version: 1, revision: 0, entregables: [] });
  assert.equal(intento.status, 423);
  assert.equal(await readFile(rutaDatos, 'utf8'), roto);
});

test('un archivo con JSON válido pero contenido irreconocible tampoco se sobrescribe', async () => {
  const raro = JSON.stringify({ version: 1, revision: 0, entregables: [{ id: 'a', padre: 'fantasma' }] });
  await writeFile(rutaDatos, raro);
  const respuesta = await leer();
  assert.equal(respuesta.motivo, 'danado');
  assert.match(respuesta.detalle[0], /no existe/);
  assert.equal((await guardar({ version: 1, revision: 0, entregables: [] })).status, 423);
  assert.equal(await readFile(rutaDatos, 'utf8'), raro);
  await rm(rutaDatos);
});

test('solo atiende peticiones dirigidas a localhost o 127.0.0.1', async () => {
  const { port } = servidor.address();
  assert.equal(await cruda('/', { Host: `localhost:${port}` }), 200);
  assert.equal(await cruda('/', { Host: `127.0.0.1:${port}` }), 200);
  assert.equal(await cruda('/', { Host: `sitio-ajeno.example:${port}` }), 403);
  assert.equal(await cruda('/api/datos', { Host: '192.168.1.20' }), 403);
});

test('rechaza escrituras desde otro origen o que no sean JSON', async () => {
  const { doc } = await leer();
  assert.equal((await guardar(doc, { Origin: 'https://sitio-ajeno.example' })).status, 403);
  assert.equal((await guardar(doc, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await guardar(doc, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await guardar(doc, { Origin: base })).status, 200);
  const malformado = await fetch(`${base}/api/datos`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformado.status, 400);
  assert.equal((await fetch(`${base}/api/datos`, { method: 'DELETE' })).status, 405);
});

test('sirve la página y la lógica compartida, con política de contenido estricta', async () => {
  const pagina = await fetch(`${base}/`);
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers.get('content-type'), /text\/html/);
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(pagina.headers.get('x-content-type-options'), 'nosniff');

  const reglas = await fetch(`${base}/lib/reglas.js`);
  assert.equal(reglas.status, 200);
  assert.match(reglas.headers.get('content-type'), /text\/javascript/);
});

test('no sirve nada fuera de public/ y lib/', async () => {
  assert.equal(await cruda('/../package.json', { Host: `127.0.0.1:${servidor.address().port}` }), 404);
  for (const ruta of ['/lib/../server.js', '/%2e%2e/package.json', '/lib/%2e%2e/servidor/app.js', '/..%2fpackage.json', '/package.json', '/datos/entregables.json', '/no-existe.js']) {
    assert.equal(await cruda(ruta, { Host: `127.0.0.1:${servidor.address().port}` }), 404, ruta);
  }
});

test('la página no carga nada de fuera', async () => {
  const carpetaPublica = new URL('../public/', import.meta.url);
  for (const archivo of await readdir(carpetaPublica)) {
    const contenido = await readFile(new URL(archivo, carpetaPublica), 'utf8');
    const sinEspacioDeNombres = contenido.replaceAll('http://www.w3.org/2000/svg', '');
    assert.doesNotMatch(sinEspacioDeNombres, /https?:\/\/|\/\/[a-z0-9-]+\.[a-z]/i, `${archivo} referencia una dirección externa`);
  }
});
