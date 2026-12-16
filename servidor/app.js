// Servidor HTTP: archivos estáticos y la API de datos. Sin dependencias.
//
// Está pensado para escuchar solo en 127.0.0.1 (ver server.js). Aun así, un
// servidor local es alcanzable desde cualquier página abierta en el navegador,
// así que además:
// - solo atiende peticiones cuyo Host sea localhost o 127.0.0.1 con su puerto
//   (corta el "DNS rebinding");
// - solo acepta escrituras del mismo origen y con cuerpo JSON (corta que otra
//   página escriba en los datos);
// - la política de contenido impide que la página pida nada fuera de sí misma.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAlmacen } from './almacen.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Prefijo de URL → carpeta. El primero que coincide gana. */
const ESTATICOS = [
  ['/lib/', path.join(RAIZ, 'lib')],
  ['/', path.join(RAIZ, 'public')],
];

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const CABECERAS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

const LIMITE_DEL_CUERPO = 5 * 1024 * 1024;

const ESTADO_POR_MOTIVO = { danado: 423, conflicto: 409, invalido: 422 };

function responder(res, estado, tipo, cuerpo, extra = {}) {
  res.writeHead(estado, { ...CABECERAS, 'Content-Type': tipo, ...extra });
  res.end(cuerpo);
}

const json = (res, estado, objeto) => responder(res, estado, 'application/json; charset=utf-8', JSON.stringify(objeto));
const texto = (res, estado, mensaje, extra) => responder(res, estado, 'text/plain; charset=utf-8', mensaje, extra);

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    const trozos = [];
    let total = 0;
    req.on('data', (trozo) => {
      total += trozo.length;
      if (total > LIMITE_DEL_CUERPO) {
        reject(Object.assign(new Error('Cuerpo demasiado grande.'), { estado: 413 }));
        req.destroy();
        return;
      }
      trozos.push(trozo);
    });
    req.on('end', () => resolve(Buffer.concat(trozos).toString('utf8')));
    req.on('error', reject);
  });
}

function resolverEstatico(rutaUrl) {
  let ruta;
  try {
    ruta = decodeURIComponent(rutaUrl);
  } catch {
    return null;
  }
  if (ruta.includes('\0')) return null;
  if (ruta === '/') ruta = '/index.html';
  for (const [prefijo, carpeta] of ESTATICOS) {
    if (!ruta.startsWith(prefijo)) continue;
    const archivo = path.resolve(carpeta, ruta.slice(prefijo.length));
    if (!archivo.startsWith(carpeta + path.sep)) return null;
    return TIPOS[path.extname(archivo)] ? archivo : null;
  }
  return null;
}

/**
 * @param {{rutaDatos: string}} opciones
 * @returns {http.Server} sin escuchar todavía
 */
export function crearServidor({ rutaDatos }) {
  const almacen = crearAlmacen(rutaDatos);

  async function guardar(req, res, origenes) {
    const origen = req.headers.origin;
    const sitio = req.headers['sec-fetch-site'];
    if ((origen !== undefined && !origenes.has(origen)) || (sitio !== undefined && sitio !== 'same-origin')) {
      return texto(res, 403, 'Origen no permitido.');
    }
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) {
      return texto(res, 415, 'Se esperaba application/json.');
    }
    let doc;
    try {
      doc = JSON.parse(await leerCuerpo(req));
    } catch (error) {
      return texto(res, error.estado ?? 400, error.estado ? error.message : 'El cuerpo no es JSON válido.');
    }
    const resultado = await almacen.guardar(doc, req.headers['if-match']);
    return json(res, resultado.ok ? 200 : ESTADO_POR_MOTIVO[resultado.motivo], resultado);
  }

  async function estatico(rutaUrl, req, res) {
    const archivo = resolverEstatico(rutaUrl);
    if (!archivo) return texto(res, 404, 'No encontrado.');
    let contenido;
    try {
      contenido = await readFile(archivo);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return texto(res, 404, 'No encontrado.');
      throw error;
    }
    return responder(res, 200, TIPOS[path.extname(archivo)], req.method === 'HEAD' ? undefined : contenido);
  }

  async function atender(req, res) {
    const { port: puerto } = servidor.address();
    const anfitriones = [`localhost:${puerto}`, `127.0.0.1:${puerto}`];
    if (!anfitriones.includes(req.headers.host)) return texto(res, 403, 'Host no permitido.');

    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return texto(res, 400, 'Dirección no válida.');
    }

    if (url.pathname === '/api/datos') {
      if (req.method === 'GET') return json(res, 200, await almacen.leer());
      if (req.method === 'PUT') return guardar(req, res, new Set(anfitriones.map((a) => `http://${a}`)));
      return texto(res, 405, 'Método no permitido.', { Allow: 'GET, PUT' });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return texto(res, 405, 'Método no permitido.', { Allow: 'GET, HEAD' });
    }
    return estatico(url.pathname, req, res);
  }

  const servidor = http.createServer((req, res) => {
    atender(req, res).catch((error) => {
      console.error(error);
      if (res.headersSent) res.destroy();
      else texto(res, 500, 'Error interno.');
    });
  });
  return servidor;
}
