import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { completar, normalizar } from '../lib/arbol.js';
import { plazosDe } from '../lib/plazo.js';
import { resumenes } from '../lib/resumen.js';
import { derivar } from '../lib/sumas.js';

// El 10 de diciembre de 2026 es jueves. A las 9am quedan 2 días hábiles hasta el viernes a las 6pm.
const AHORA = '2026-12-10T09:00';
const VIERNES = '2026-12-11T18:00';

const de = (entregables, ahora = AHORA) => {
  const derivados = derivar(entregables.map(completar));
  return resumenes(derivados, plazosDe(derivados, ahora), ahora);
};
const ejemplo = async (ahora) => {
  const doc = normalizar(JSON.parse(await readFile(new URL('../ejemplo/entregables.ejemplo.json', import.meta.url), 'utf8')));
  return de(doc.entregables, ahora);
};

test('resumen de un entregable: nombre y fecha, si llega, el trabajo que falta y sus hijos directos', async () => {
  const resumen = await ejemplo('2026-12-10T10:00');
  assert.equal(
    resumen.deEntregable('web'),
    [
      '*Renovación del sitio web* — 31 mar 2027 6pm',
      '🟡 No se sabe si llega: falta definir 1 tarea y faltan tareas por identificar',
      'Faltan 13 d de trabajo · quedan 80 días hábiles · ya hechos 2 d',
      '• Contenido: faltan 6 d',
      '• Diseño: faltan 4 d y 1 tarea sin definir',
      '• Publicación: faltan 3 d · espera a Contenido, Diseño',
      '',
      'Estado al jue 10 dic.',
      '',
    ].join('\n'),
  );
  assert.equal(
    resumen.deEntregable('web-contenido'),
    [
      '*Contenido*',
      '⚪ Sin fecha tentativa',
      'Faltan 6 d de trabajo · ya hechos 2 d',
      '• Reescribir los textos de las páginas principales: faltan 6 d · para el 15 ene 2027 2pm',
      '• Sesión de fotos del equipo: hecho ✅',
      '• Vídeo de presentación: despriorizado, ya no se hará',
      '',
      'Estado al jue 10 dic.',
      '',
    ].join('\n'),
  );
});

test('resumen de un entregable: una hoja, con el aviso cuando no llega', async () => {
  assert.equal((await ejemplo('2026-12-10T10:00')).deEntregable('web-maqueta'), '*Maqueta de la portada* — 8 ene 2027 9am\n🟢 Llega\nFaltan 4 d de trabajo · quedan 21 días hábiles\n\nEstado al jue 10 dic.\n');
  const tarde = await ejemplo('2027-01-07T15:00');
  assert.equal(tarde.deEntregable('web-maqueta'), '*Maqueta de la portada* — 8 ene 9am\n🔴 No llega\nFaltan 4 d de trabajo · quedan 0,4 días hábiles\n\nEstado al jue 7 ene.\n');
  assert.ok(tarde.deEntregable('web-diseno').includes('• Maqueta de la portada: faltan 4 d · para el 8 ene 9am (🔴 no llega)'), 'el padre lo dice junto a la fecha del hijo');
  assert.ok(tarde.deEntregable('web-diseno').includes('• Guía de estilos: sin definir · espera a Maqueta de la portada'));
});

test('resumen general: el total y todas las raíces, sin sus hijos', async () => {
  assert.equal(
    (await ejemplo('2026-12-10T10:00')).general(),
    [
      '*Resumen de entregables* — al jue 10 dic',
      'En total faltan 19 d de trabajo y 3 tareas sin definir.',
      '',
      '*Renovación del sitio web* — 31 mar 2027 6pm',
      '🟡 No se sabe si llega: falta definir 1 tarea y faltan tareas por identificar',
      'Faltan 13 d de trabajo · quedan 80 días hábiles · ya hechos 2 d',
      '',
      '*Mudanza de oficina*',
      '⚪ Sin fecha tentativa',
      'Faltan 6 d de trabajo y 1 tarea sin definir',
      '',
      '*Boletín interno*',
      '⚪ Sin fecha tentativa',
      'Falta definir cuánto trabajo queda',
      '',
    ].join('\n'),
  );
});

test('resumen general: lo hecho sale como hecho, lo despriorizado no sale y sin nada por definir no lo menciona', () => {
  const resumen = de([
    { id: 'a', nombre: 'A', dias: 2, estimacionInicial: 5, hecho: true },
    { id: 'b', nombre: 'B', dias: 3, despriorizado: true },
    { id: 'c', nombre: ' ', dias: 1 },
  ]);
  assert.equal(resumen.general(), '*Resumen de entregables* — al jue 10 dic\nEn total faltan 1 d de trabajo.\n\n*A*\n✅ Hecho\nTrabajo hecho: 5 d\n\n*(sin nombre)*\n⚪ Sin fecha tentativa\nFaltan 1 d de trabajo\n');
  assert.equal(resumen.deEntregable('b'), '*B*\n⚪ Despriorizado: ya no se hará\n\nEstado al jue 10 dic.\n');
});

test('resumen: cada estado del plazo, con lo que necesita solo cuando no es el trabajo que falta', () => {
  const estado = (entregables, id = 'p', ahora = AHORA) => de(entregables, ahora).deEntregable(id).split('\n').slice(1, 3);
  assert.deepEqual(estado([{ id: 'p', nombre: 'P', dias: 1, fechaTentativa: VIERNES }]), ['🟢 Llega', 'Faltan 1 d de trabajo · quedan 2 días hábiles']);
  assert.deepEqual(estado([{ id: 'p', nombre: 'P', dias: 1.5, fechaTentativa: VIERNES }]), ['🟡 Llega justo', 'Faltan 1,5 d de trabajo · quedan 2 días hábiles']);
  assert.deepEqual(estado([{ id: 'p', nombre: 'P', dias: 3, fechaTentativa: VIERNES }]), ['🔴 No llega', 'Faltan 3 d de trabajo · quedan 2 días hábiles']);
  assert.deepEqual(estado([{ id: 'p', nombre: 'P', dias: 3, fechaTentativa: '2026-12-09T18:00' }]), ['🔴 La fecha ya pasó', 'Faltan 3 d de trabajo']);
  assert.deepEqual(estado([{ id: 'p', nombre: 'P', fechaTentativa: VIERNES }]), ['🟡 No se sabe si llega: falta definir 1 tarea', 'Falta definir cuánto trabajo queda · quedan 2 días hábiles']);
  assert.deepEqual(estado([{ id: 'p', nombre: 'P', dias: 0.5, fechaTentativa: '2026-12-10T18:00' }], 'p', '2026-12-10T09:00'), ['🟡 Llega justo', 'Faltan 0,5 d de trabajo · queda 1 día hábil']);

  const enParalelo = [{ id: 'p', nombre: 'P', fechaTentativa: VIERNES }, { id: 'a', padre: 'p', nombre: 'A', dias: 1, paralelizable: true }, { id: 'b', padre: 'p', nombre: 'B', dias: 1, paralelizable: true }];
  assert.deepEqual(estado(enParalelo), ['🟢 Llega: necesita 1 d, con trabajo en paralelo', 'Faltan 2 d de trabajo · quedan 2 días hábiles']);

  const conEspera = [{ id: 'x', nombre: 'X', dias: 2 }, { id: 'p', nombre: 'P', dias: 1, fechaTentativa: VIERNES, dependeDe: ['x'] }];
  assert.deepEqual(estado(conEspera), ['🔴 No llega: necesita 3 d, contando lo que tiene que esperar', 'Faltan 1 d de trabajo · quedan 2 días hábiles']);

  const dependeDeAlgoSinDefinir = [{ id: 'x', nombre: 'X' }, { id: 'p', nombre: 'P', dias: 1, fechaTentativa: VIERNES, dependeDe: ['x'] }];
  assert.deepEqual(estado(dependeDeAlgoSinDefinir), ['🟡 No se sabe si llega: depende de algo que está sin definir', 'Faltan 1 d de trabajo · quedan 2 días hábiles']);
});
