// Punto de entrada: `pnpm start`.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearServidor } from './servidor/app.js';

// Solo esta máquina. A propósito no es configurable: cambiarlo expondría los
// datos a la red.
const ANFITRION = '127.0.0.1';
const PUERTO = Number(process.env.PUERTO ?? 4310);

const carpeta = path.dirname(fileURLToPath(import.meta.url));
const rutaDatos = path.resolve(process.env.ENTREGABLES_DATOS ?? path.join(carpeta, 'datos', 'entregables.json'));

if (!Number.isInteger(PUERTO) || PUERTO < 1 || PUERTO > 65535) {
  console.error(`PUERTO no es un puerto válido: ${process.env.PUERTO}`);
  process.exit(1);
}

const servidor = crearServidor({ rutaDatos });

servidor.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`El puerto ${PUERTO} ya está en uso. Prueba con otro: PUERTO=4311 pnpm start`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

servidor.listen(PUERTO, ANFITRION, () => {
  console.log(`Entregables: http://localhost:${PUERTO}`);
  console.log(`Datos:       ${rutaDatos}`);
});
