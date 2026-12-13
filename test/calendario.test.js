import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TOPE_DE_DIAS,
  agregarFeriado,
  avanzarDiasHabiles,
  calendarioDe,
  capacidadDelDia,
  erroresDeRango,
  fondoDelDia,
  habilesEntre,
  momentoDe,
  normalizarRangos,
  posicionDe,
  primerMomentoHabil,
  quitarFeriado,
  sumarDias,
} from '../lib/calendario.js';
import { diasHabilesEntre } from '../lib/fechas.js';

// Diciembre de 2026: el lunes es el 7 y el 14; el viernes, el 11 y el 18.
const calendario = (feriados = [], libres = {}) =>
  calendarioDe({ feriados, personas: Object.entries(libres).map(([id, rangos]) => ({ id, nombre: id, libres: rangos })) });
const rango = (desde, hasta = desde, parte = 'dia') => ({ desde, hasta, parte });

test('capacidad: cero el fin de semana y en lo que cubre un feriado, entero o de medio día', () => {
  const cal = calendario([rango('2026-12-08'), rango('2026-12-09', '2026-12-10', 'manana'), rango('2026-12-11', '2026-12-11', 'tarde')]);
  assert.deepEqual(capacidadDelDia(cal, '2026-12-07'), { manana: 1, tarde: 1 });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-08'), { manana: 0, tarde: 0 });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-09'), { manana: 0, tarde: 1 }, 'la parte vale para cada día del rango');
  assert.deepEqual(capacidadDelDia(cal, '2026-12-10'), { manana: 0, tarde: 1 });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-11'), { manana: 1, tarde: 0 });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-12'), { manana: 0, tarde: 0 }, 'sábado');
  assert.deepEqual(capacidadDelDia(null, '2026-12-13'), { manana: 0, tarde: 0 }, 'domingo, sin calendario');
  assert.deepEqual(capacidadDelDia(null, '2026-12-08'), { manana: 1, tarde: 1 });
});

test('capacidad: con personas, se trabaja mientras alguna no esté libre', () => {
  const cal = calendario([rango('2026-12-10', '2026-12-10', 'tarde')], {
    ana: [rango('2026-12-08'), rango('2026-12-09', '2026-12-09', 'manana')],
    luis: [rango('2026-12-08', '2026-12-09', 'tarde')],
  });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-08', ['ana']), { manana: 0, tarde: 0 });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-08', ['luis']), { manana: 1, tarde: 0 });
  assert.deepEqual(capacidadDelDia(cal, '2026-12-08', ['ana', 'luis']), { manana: 1, tarde: 0 }, 'por la mañana está Luis');
  assert.deepEqual(capacidadDelDia(cal, '2026-12-09', ['ana', 'luis']), { manana: 1, tarde: 1 }, 'cada media jornada hay alguien');
  assert.deepEqual(capacidadDelDia(cal, '2026-12-08'), { manana: 1, tarde: 1 }, 'sin personas no cuentan los días libres');
  assert.deepEqual(capacidadDelDia(cal, '2026-12-08', ['marta']), { manana: 1, tarde: 1 }, 'una persona sin días libres está siempre');
  assert.deepEqual(capacidadDelDia(cal, '2026-12-10', ['marta']), { manana: 1, tarde: 0 }, 'el feriado vale para todos');
});

test('fondo del día: fin de semana y feriado entero o de medio día', () => {
  const cal = calendario([rango('2026-12-08'), rango('2026-12-09', '2026-12-09', 'tarde'), rango('2026-12-10', '2026-12-10', 'manana'), rango('2026-12-10', '2026-12-10', 'tarde')]);
  assert.deepEqual(fondoDelDia(cal, '2026-12-07'), { finDeSemana: false, feriado: null });
  assert.deepEqual(fondoDelDia(cal, '2026-12-08'), { finDeSemana: false, feriado: 'dia' });
  assert.deepEqual(fondoDelDia(cal, '2026-12-09'), { finDeSemana: false, feriado: 'tarde' });
  assert.deepEqual(fondoDelDia(cal, '2026-12-10'), { finDeSemana: false, feriado: 'dia' }, 'mañana y tarde por separado hacen el día entero');
  assert.deepEqual(fondoDelDia(null, '2026-12-12'), { finDeSemana: true, feriado: null });
});

test('primer momento hábil: salta lo que no se trabaja y se queda dentro de una media jornada que cuenta', () => {
  assert.equal(primerMomentoHabil('2026-12-07T10:30'), '2026-12-07T10:30');
  assert.equal(primerMomentoHabil('2026-12-07T07:00'), '2026-12-07T09:00');
  assert.equal(primerMomentoHabil('2026-12-11T18:00'), '2026-12-14T09:00', 'de viernes a las 6pm, al lunes');
  assert.equal(primerMomentoHabil('2026-12-12T12:00'), '2026-12-14T09:00');
  const cal = calendario([rango('2026-12-14', '2026-12-14', 'manana')], { ana: [rango('2026-12-14', '2026-12-15')] });
  assert.equal(primerMomentoHabil('2026-12-14T10:00', { calendario: cal }), '2026-12-14T14:00');
  assert.equal(primerMomentoHabil('2026-12-11T18:00', { calendario: cal, personas: ['ana'] }), '2026-12-16T09:00');
});

test('avanzar: con decimales, cruzando el fin de semana y un feriado', () => {
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 1), '2026-12-07T18:00', 'termina al final del día, no al empezar el siguiente');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 0.5), '2026-12-07T14:00');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 0.25), '2026-12-07T11:30', 'lineal dentro de la mañana');
  assert.equal(avanzarDiasHabiles('2026-12-07T14:00', 0.25), '2026-12-07T16:00', 'y dentro de la tarde');
  assert.equal(avanzarDiasHabiles('2026-12-11T14:00', 2.5), '2026-12-15T18:00', 'viernes tarde, lunes y martes');
  assert.equal(avanzarDiasHabiles('2026-12-07T10:00', 0), '2026-12-07T10:00');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 5), '2026-12-11T18:00');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 210), avanzarDiasHabiles('2026-12-07T09:00', 210, { calendario: calendario() }));

  const cal = calendario([rango('2026-12-14'), rango('2026-12-15', '2026-12-15', 'manana')]);
  assert.equal(avanzarDiasHabiles('2026-12-11T14:00', 1, { calendario: cal }), '2026-12-15T18:00', 'viernes tarde y martes tarde');
  assert.equal(avanzarDiasHabiles('2026-12-11T09:00', 2, { calendario: cal }), '2026-12-16T14:00');
});

test('avanzar: los días libres alargan solo el trabajo de quien los tiene', () => {
  const cal = calendario([], { ana: [rango('2026-12-08')], luis: [rango('2026-12-08', '2026-12-08', 'manana')] });
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 2, { calendario: cal, personas: ['ana'] }), '2026-12-09T18:00');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 2, { calendario: cal, personas: ['luis'] }), '2026-12-09T14:00');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 2, { calendario: cal, personas: ['ana', 'luis'] }), '2026-12-09T14:00', 'avanza mientras alguna esté');
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 2, { calendario: cal }), '2026-12-08T18:00');
});

test('días hábiles entre dos momentos: sin calendario, lo mismo que diasHabilesEntre', () => {
  // Pares de momentos repartidos por dos años, a horas de dentro y de fuera de la jornada.
  const horas = ['00:00', '07:15', '09:00', '11:30', '14:00', '16:40', '18:00', '23:59'];
  const base = posicionDe('2026-12-03T00:00');
  let semilla = 7;
  const azar = (n) => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla % n;
  };
  for (let i = 0; i < 300; i += 1) {
    const desde = `${momentoDe(base + azar(700) * 1440).slice(0, 10)}T${horas[azar(horas.length)]}`;
    const hasta = `${momentoDe(base + azar(700) * 1440).slice(0, 10)}T${horas[azar(horas.length)]}`;
    assert.equal(habilesEntre(desde, hasta), diasHabilesEntre(desde, hasta), `${desde} → ${hasta}`);
    assert.equal(habilesEntre(desde, hasta, { calendario: calendario() }), diasHabilesEntre(desde, hasta));
  }
});

test('días hábiles entre dos momentos: sin feriados y, con personas, sin lo que todas tienen libre', () => {
  const cal = calendario([rango('2026-12-08'), rango('2026-12-09', '2026-12-09', 'tarde')], { ana: [rango('2026-12-10')] });
  assert.equal(habilesEntre('2026-12-07T09:00', '2026-12-11T18:00', { calendario: cal }), 3.5);
  assert.equal(habilesEntre('2026-12-07T09:00', '2026-12-11T18:00', { calendario: cal, personas: ['ana'] }), 2.5);
  assert.equal(habilesEntre('2026-12-09T09:00', '2026-12-09T12:30', { calendario: cal }), 0.35);
  assert.equal(habilesEntre('2026-12-09T16:00', '2026-12-09T18:00', { calendario: cal }), 0);
  // Lo que se avanza es lo que se cuenta.
  const fin = avanzarDiasHabiles('2026-12-04T11:00', 7.3, { calendario: cal, personas: ['ana'] });
  assert.equal(habilesEntre('2026-12-04T11:00', fin, { calendario: cal, personas: ['ana'] }), 7.3);
});

test('un rango absurdo no cuelga la cuenta: pasado el tope solo cuentan los fines de semana', () => {
  const cal = calendario([], { ana: [rango('2027-01-01', '9999-12-31')] });
  const fin = avanzarDiasHabiles('2026-12-31T09:00', 2, { calendario: cal, personas: ['ana'] });
  assert.ok(fin > '2036-12-31' && fin < '2037-02-01', `termina cerca del tope de ${TOPE_DE_DIAS} días: ${fin}`);
  assert.ok(primerMomentoHabil('2027-01-01T09:00', { calendario: cal, personas: ['ana'] }) < '2037-02-01');
  assert.equal(habilesEntre('2026-12-31T09:00', '2027-01-08T18:00', { calendario: cal, personas: ['ana'] }), 1);
  assert.equal(avanzarDiasHabiles('2026-12-07T09:00', 1e9), '9999-12-31T18:00', 'unos días absurdos se quedan en el último momento que se puede escribir');
});

test('rangos: validación, lo que se rellena al leer y el orden', () => {
  assert.deepEqual(erroresDeRango(rango('2026-12-08', '2026-12-09', 'tarde')), []);
  assert.match(erroresDeRango(rango('2026-02-30'))[0], /«desde» debe ser un día/);
  assert.match(erroresDeRango(rango('2026-12-09', '2026-12-08'))[0], /«hasta» no puede ser anterior a «desde»/);
  assert.match(erroresDeRango(rango('2026-12-09', '2026-12-09', 'noche'))[0], /«parte» debe ser dia, manana o tarde/);
  assert.match(erroresDeRango('2026-12-09')[0], /debe ser un objeto/);
  assert.deepEqual(normalizarRangos([{ desde: '2026-12-25' }, { desde: '2026-01-01', parte: 'manana' }]), [rango('2026-01-01', '2026-01-01', 'manana'), rango('2026-12-25')]);
  assert.deepEqual(normalizarRangos([{ desde: 3 }, 'x']), [{ desde: 3, hasta: 3, parte: 'dia' }, 'x'], 'lo que no es un rango queda para que la validación lo señale');
});

test('agregarFeriado y quitarFeriado: en orden, sin repetir y sin tocar el original', () => {
  const doc = { feriados: [] };
  const conNavidad = agregarFeriado(doc, { desde: '2026-12-25' });
  const conDos = agregarFeriado(conNavidad, rango('2026-12-08', '2026-12-08', 'tarde'));
  assert.deepEqual(conDos.feriados, [rango('2026-12-08', '2026-12-08', 'tarde'), rango('2026-12-25')]);
  assert.deepEqual(doc.feriados, []);
  assert.throws(() => agregarFeriado(conDos, rango('2026-12-25')), /Ya está anotado ese feriado/);
  assert.equal(agregarFeriado(conDos, rango('2026-12-25', '2026-12-25', 'manana')).feriados.length, 3, 'otra parte del mismo día no es un duplicado');
  assert.throws(() => agregarFeriado(doc, rango('2026-12-25', '2026-12-24')), /«hasta» no puede ser anterior/);
  assert.throws(() => agregarFeriado(doc, { desde: 'mañana' }), /«desde» debe ser un día/);
  assert.deepEqual(quitarFeriado(conDos, { desde: '2026-12-25' }).feriados, [rango('2026-12-08', '2026-12-08', 'tarde')]);
  assert.equal(quitarFeriado(conDos, rango('2026-12-31')), conDos, 'quitar uno que no está no cambia nada');
  assert.deepEqual(agregarFeriado({}, rango('2026-12-25')).feriados, [rango('2026-12-25')], 'un documento de antes, sin la lista');
});

test('sumarDias y posiciones: ida y vuelta', () => {
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(sumarDias('2024-03-01', -1), '2024-02-29');
  assert.equal(momentoDe(posicionDe('2026-12-07T16:40')), '2026-12-07T16:40');
  assert.equal(momentoDe(posicionDe('2026-12-07T16:40') + 0.4), '2026-12-07T16:40', 'se redondea al minuto');
  assert.throws(() => posicionDe('2026-12-07'), /no es un momento/);
});
