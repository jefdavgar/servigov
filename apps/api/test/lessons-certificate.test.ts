import { afterEach, describe, expect, it } from 'vitest';
import {
  CertificateNotReady,
  CertificateResponse,
  CertificateVerifyResponse,
  LessonAnswerResponse,
  LessonResponse,
  MyRouteResponse,
} from '@servigov/contracts';
import { lessonId, schema, SEED } from '@servigov/db';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const GOOD = [
  'Buenos días, entiendo su molestia, tres veces es mucho.',
  'Primero le muestro el paso a paso para descargar el recibo en línea.',
  '¿Le quedó claro o tiene alguna duda?',
];

async function setup() {
  t = await makeApp();
  const laura = await login(t, SEED.emails.laura);
  const call = (cookie: string, method: 'GET' | 'POST', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const answer = async (id: string, payload: object) => {
    const r = await call(laura, 'POST', `/api/lessons/${id}/answer`, payload);
    expect(r.statusCode, r.body).toBe(200);
    return LessonAnswerResponse.parse(r.json());
  };
  return { laura, call, answer };
}

async function practiceValidated(call: Awaited<ReturnType<typeof setup>>['call'], laura: string, marta: string, caseId: string, validate = true) {
  const s = (await call(laura, 'POST', '/api/practice/start', { caseId })).json();
  for (const texto of GOOD) await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto });
  await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`);
  t.clock.now = new Date(t.clock.now.getTime() + 60_000);
  if (validate) expect((await call(marta, 'POST', `/api/reviews/${s.attempt.id}`, { decision: 'confirma' })).statusCode).toBe(200);
  return s.attempt.id as string;
}

describe('lecciones', () => {
  it('GET nunca entrega las respuestas; fuera de la ruta, 404', async () => {
    const { laura, call } = await setup();
    const r = await call(laura, 'GET', `/api/lessons/${lessonId(1, 3)}`);
    expect(r.statusCode).toBe(200);
    const body = LessonResponse.parse(r.json());
    expect(body.leccion.tipo).toBe('quiz');
    expect(r.body).not.toMatch(/correcta/);
    expect(body.progreso).toEqual({ completada: false, mensajes: [] });
    expect((await call(laura, 'GET', '/api/lessons/00000000-0000-4000-8000-000000000999')).statusCode).toBe(404);
  });

  it('quiz en el chat: la API califica, Sofía acompaña; al completar emite leccion_completada una sola vez', async () => {
    const { laura, call, answer } = await setup();
    const quiz = lessonId(1, 3);
    const wrong = await answer(quiz, { preguntaId: 'u1-q1', respuesta: '0' });
    expect(wrong).toMatchObject({ correcta: false, completada: false });
    expect(wrong.mensajes.map((m) => m.role)).toEqual(['sofia', 'servidor', 'sofia']);
    expect(wrong.mensajes[1]!.texto).toBe('Debe allegar el soporte pertinente');
    const right = await answer(quiz, { preguntaId: 'u1-q1', respuesta: '1' });
    expect(right).toMatchObject({ correcta: true, completada: true });
    expect(right.mensajes.map((m) => m.role)).toEqual(['servidor', 'sofia']);
    await answer(quiz, { preguntaId: 'u1-q1', respuesta: '0' });

    const events = (await t.db.db.select().from(schema.events)).filter((e) => e.tipo === 'leccion_completada');
    expect(events.map((e) => e.payload)).toEqual([{ routeId: SEED.route, unitId: SEED.units[0], lessonId: quiz }]);
    const ruta = MyRouteResponse.parse((await call(laura, 'GET', '/api/me/route')).json());
    expect(ruta.unidades[0]!.lecciones.find((l) => l.id === quiz)!.estado).toBe('hecha');

    const bad = await call(laura, 'POST', `/api/lessons/${quiz}/answer`, { respuesta: '1' });
    expect(bad.json().error.code).toBe('falta_pregunta');
    expect((await call(laura, 'POST', `/api/lessons/${quiz}/answer`, { preguntaId: 'otra', respuesta: '1' })).json().error.code).toBe('pregunta_invalida');
  });

  it('video con pausa y clase con Sofía se completan; la práctica va por /practice', async () => {
    const { laura, call, answer } = await setup();
    expect(await answer(lessonId(1, 1), { preguntaId: 'u1-v-p1', respuesta: 'Reconocer cómo se siente' })).toMatchObject({ correcta: true, completada: true });
    const clase = lessonId(1, 2);
    expect((await answer(clase, { respuesta: 'Saludo y escucho.' })).completada).toBe(false);
    await answer(clase, { respuesta: 'Le explico en pasos.' });
    const third = await answer(clase, { respuesta: 'Pregunto si quedó claro.' });
    expect(third.completada).toBe(true);
    expect(third.mensajes.every((m) => m.isAi === (m.role === 'sofia'))).toBe(true);
    const prog = LessonResponse.parse((await call(laura, 'GET', `/api/lessons/${clase}`)).json()).progreso!;
    expect(prog.completada).toBe(true);
    expect(prog.mensajes[0]!.role).toBe('sofia');
    expect((await call(laura, 'POST', `/api/lessons/${lessonId(1, 4)}/answer`, { respuesta: 'hola' })).json().error.code).toBe('usa_practica');
  });
});

describe('certificado', () => {
  it('409 con la razón mientras falte validación humana; la propuesta de la IA no cuenta', async () => {
    const { laura, call } = await setup();
    const marta = await login(t, SEED.emails.marta);
    const none = await call(laura, 'POST', `/api/certificates/${SEED.route}`);
    expect(none.statusCode).toBe(409);
    expect(CertificateNotReady.parse(none.json()).error.details).toMatchObject({ razon: 'faltan_unidades_validadas' });
    await practiceValidated(call, laura, marta, SEED.cases.empatia);
    await practiceValidated(call, laura, marta, SEED.cases.claridad);
    await practiceValidated(call, laura, marta, SEED.cases.informacion, false); // solo propuesta IA
    const r = await call(laura, 'POST', `/api/certificates/${SEED.route}`);
    expect(r.statusCode).toBe(409);
    const body = CertificateNotReady.parse(r.json());
    expect(body.error.details.unidadesPendientes).toEqual([SEED.units[2]]);
    expect(body.error.message).toMatch(/Información correcta del trámite/);
    expect(await t.db.db.select().from(schema.certificates)).toEqual([]);
  });

  it('con las obligatorias validadas: código verificable, quién validó cada unidad, verificación pública', async () => {
    const { laura, call } = await setup();
    const marta = await login(t, SEED.emails.marta);
    const ids = [];
    for (const c of [SEED.cases.empatia, SEED.cases.claridad, SEED.cases.informacion]) ids.push(await practiceValidated(call, laura, marta, c));
    const r = await call(laura, 'POST', `/api/certificates/${SEED.route}`);
    expect(r.statusCode).toBe(201);
    const { certificado } = CertificateResponse.parse(r.json());
    expect(certificado.codigo).toMatch(/^SG-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(certificado.validadoPor).toBe(SEED.users.marta);
    expect(certificado.unidades!.map((u) => [u.unitId, u.attemptId, u.validadoPor.nombre])).toEqual([
      [SEED.units[0], ids[0], 'Marta Peña'],
      [SEED.units[1], ids[1], 'Marta Peña'],
      [SEED.units[2], ids[2], 'Marta Peña'],
    ]);
    const states = (await t.db.db.select().from(schema.attempts)).map((a) => a.estado);
    expect(states).toEqual(['certificado_emitido', 'certificado_emitido', 'certificado_emitido']);
    expect(t.outbox.at(-1)!.subject).toMatch(/certificado/);

    const again = await call(laura, 'POST', `/api/certificates/${SEED.route}`);
    expect(again.statusCode).toBe(200);
    expect(CertificateResponse.parse(again.json()).certificado.id).toBe(certificado.id);

    const v = await t.app.inject({ method: 'GET', url: `/api/certificates/${certificado.codigo!.toLowerCase()}/verificar` });
    expect(v.statusCode).toBe(200);
    expect(CertificateVerifyResponse.parse(v.json())).toEqual({
      valido: true,
      codigo: certificado.codigo,
      nombre: 'Laura Gómez',
      ruta: 'Atención a la ciudadanía · nivel 1',
      entidad: 'Secretaría Distrital de Trámites (ficticia)',
      emitidoEn: certificado.emitidoEn,
      venceEn: certificado.venceEn,
      vigente: true,
    });
    expect(v.body).not.toMatch(/@|Marta|attempt/);
    expect((await t.app.inject({ method: 'GET', url: '/api/certificates/SG-0000-0000/verificar' })).statusCode).toBe(404);

    const carlos = await login(t, SEED.emails.carlos);
    const d = (await call(carlos, 'GET', '/api/admin/dashboard')).json();
    expect(d.avancePorRuta[0].certificados).toBe(1);
    expect(d.certificadosEmitidos[0].certificados).toBe(1);
  });
});
