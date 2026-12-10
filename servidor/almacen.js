// Lectura y escritura del archivo de datos.
//
// Garantías:
// - Nunca se escribe sobre un archivo que no se pudo leer como datos válidos.
// - La escritura es atómica: archivo temporal en la misma carpeta y renombrado.
// - No se pisa un cambio ajeno: otra pestaña (revisión distinta) o una edición
//   a mano del archivo (cambió en disco desde la última vez que lo vimos).

import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { documentoVacio, normalizar, validar } from '../lib/arbol.js';

const MAXIMO_DE_ERRORES = 20;

export function crearAlmacen(ruta) {
  /** Fecha y tamaño del archivo la última vez que lo leímos o escribimos. */
  let huella;
  /** Las operaciones van una detrás de otra. */
  let cola = Promise.resolve();
  const enCola = (operacion) => {
    const resultado = cola.then(operacion);
    cola = resultado.catch(() => {});
    return resultado;
  };

  async function huellaActual() {
    try {
      const s = await stat(ruta);
      return `${s.mtimeMs}:${s.size}`;
    } catch (error) {
      if (error.code === 'ENOENT') return 'ausente';
      throw error;
    }
  }

  const danado = (mensaje, detalle) => ({ ok: false, motivo: 'danado', mensaje, detalle, ruta });

  async function leerDisco() {
    let texto;
    try {
      texto = await readFile(ruta, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return { ok: true, doc: documentoVacio(), ruta };
      throw error;
    }
    let crudo;
    try {
      crudo = JSON.parse(texto);
    } catch (error) {
      return danado('El archivo de datos no es JSON válido.', [error.message]);
    }
    const doc = normalizar(crudo);
    const errores = validar(doc);
    if (errores.length) {
      return danado('El archivo de datos tiene contenido que la herramienta no reconoce.', errores.slice(0, MAXIMO_DE_ERRORES));
    }
    return { ok: true, doc, ruta };
  }

  async function escribirAtomico(texto) {
    await mkdir(path.dirname(ruta), { recursive: true });
    const temporal = `${ruta}.tmp-${process.pid}`;
    try {
      const archivo = await open(temporal, 'w', 0o600);
      try {
        await archivo.writeFile(texto, 'utf8');
        await archivo.sync();
      } finally {
        await archivo.close();
      }
      await rename(temporal, ruta);
    } catch (error) {
      await unlink(temporal).catch(() => {});
      throw error;
    }
  }

  return {
    ruta,

    /** @returns {Promise<{ok: true, doc: object, ruta: string} | {ok: false, motivo: 'danado', mensaje: string, detalle: string[], ruta: string}>} */
    leer: () =>
      enCola(async () => {
        const vista = await huellaActual();
        const resultado = await leerDisco();
        huella = vista;
        return resultado;
      }),

    /**
     * Guarda `doc`, cuya `revision` debe ser la del archivo actual. La nueva
     * revisión es esa más uno.
     * @returns {Promise<{ok: true, revision: number} | {ok: false, motivo: 'danado'|'conflicto'|'invalido', mensaje: string, detalle?: string[]}>}
     */
    guardar: (doc) =>
      enCola(async () => {
        const vista = await huellaActual();
        const actual = await leerDisco();
        if (!actual.ok) return actual;

        const cambioEnDisco = huella !== undefined && vista !== huella;
        if (cambioEnDisco || actual.doc.revision !== doc?.revision) {
          return { ok: false, motivo: 'conflicto', mensaje: 'Los datos cambiaron fuera de esta pestaña.' };
        }

        const nuevo = normalizar(doc);
        const errores = validar(nuevo);
        if (errores.length) {
          return { ok: false, motivo: 'invalido', mensaje: 'Los datos enviados no son válidos.', detalle: errores.slice(0, MAXIMO_DE_ERRORES) };
        }
        nuevo.revision += 1;
        await escribirAtomico(`${JSON.stringify(nuevo, null, 2)}\n`);
        huella = await huellaActual();
        return { ok: true, revision: nuevo.revision };
      }),
  };
}
