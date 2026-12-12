import { afterEach, describe, expect, it } from 'vitest';
import {
  CertificateResponse,
  CertificateVerifyResponse,
  MyProgressResponse,
  MyRouteResponse,
  OkResponse,
  PuntosResponse,
  ReminderPrefs,
  RepasoAnswerResponse,
} from '@servigov/contracts';
import { lessonId, schema, SEED } from '@servigov/db';
import { enviarRecordatorios } from '../src/services/programa';
import { login, makeApp, sessionCookie, type TestApp } from './helpers';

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
const silent = { warn: () => undefined, error: () => undefined, info: () => undefined };

async function setup() {
  t = await makeApp();
  const laura = await login(t, SEED.emails.laura);
  const marta = await login(t, SEED.emails.marta);
  const call = (cookie: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  /** Cookie con el reloj actual (el reloj avanza días y la sesión dura horas). */
  const as = (userId: string) => sessionCookie(t.app, userId, t.clock.now);
  const progress = async (cookie = as(SEED.users.laura)) => {
    const r = await call(cookie, 'GET', '/api/me/progreso');
    expect(r.statusCode, r.body).toBe(200);
    return MyProgressResponse.parse(r.json());
  };
  const practice = async (caseId: string, validate = true) => {
    const s = (await call(laura, 'POST', '/api/practice/start', { caseId })).json();
    for (const texto of GOOD) await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto });
    expect((await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`)).statusCode).toBe(200);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    if (validate) expect((await call(marta, 'POST', `/api/reviews/${s.attempt.id}`, { decision: 'confirma' })).statusCode).toBe(200);
    return s.attempt.id as string;
  };
  const events = async (tipo: string) => (await t.db.db.select().from(schema.events)).filter((e) => e.tipo === tipo);
  return { laura, marta, call, progress, practice, events, as };
}

describe('GET /me/progreso', () => {
  it('exige sesión; persona nueva en cero con las 3 habilidades y recordatorio por defecto', async () => {
    const { progress } = await setup();
    expect((await t.app.inject({ method: 'GET', url: '/api/me/progreso' })).statusCode).toBe(401);
    const p = await progress();
    expect(p).toMatchObject({ xp: 0, nivelGeneral: { nivel: 1, xpNivel: 0, xpSiguiente: 100 }, racha: { dias: 0, hoyHecho: false }, insignia: null, repasosHoy: [], xpReciente: [] });
    expect(p.habilidades.map((h) => [h.habilidad, h.nivel, h.unidadesNivel])).toEqual([
      ['tecnica', 1, 2],
      ['socioemocional', 1, 1],
      ['estrategica', 1, 0],
    ]);
    expect(p.recordatorio).toEqual({ activo: true, hora: '07:30', canal: 'app', dias: [1, 2, 3, 4, 5, 6] });
  });

  it('XP por lección y quiz perfecto, idempotente; la racha cuenta el día', async () => {
    const { laura, call, progress } = await setup();
    const answer = (id: string, payload: object) => call(laura, 'POST', `/api/lessons/${id}/answer`, payload);
    expect((await answer(lessonId(1, 3), { preguntaId: 'u1-q1', respuesta: '1' })).json().completada).toBe(true);
    await answer(lessonId(1, 3), { preguntaId: 'u1-q1', respuesta: '1' });
    const p = await progress();
    expect(p.xp).toBe(15);
    expect(p.xpReciente.map((x) => x.motivo).sort()).toEqual(['leccion_completada', 'quiz_perfecto']);
    expect(p.racha).toMatchObject({ dias: 1, mejor: 1, hoyHecho: true });
    expect(await t.db.db.select().from(schema.xpLedger)).toHaveLength(2);
  });

  it('un fallo antes de acertar: lección completada sin quiz perfecto', async () => {
    const { laura, call, progress } = await setup();
    await call(laura, 'POST', `/api/lessons/${lessonId(1, 3)}/answer`, { preguntaId: 'u1-q1', respuesta: '0' });
    await call(laura, 'POST', `/api/lessons/${lessonId(1, 3)}/answer`, { preguntaId: 'u1-q1', respuesta: '1' });
    expect((await progress()).xp).toBe(10);
  });

  it('práctica enviada y validada dan XP; la unidad lograda sube de nivel una vez, crea repasos y el repaso cuenta una sola vez', async () => {
    const { laura, call, progress, practice, events, as } = await setup();
    await practice(SEED.cases.empatia);
    const p = await progress();
    expect(p.xp).toBe(50);
    expect(p.habilidades.find((h) => h.habilidad === 'socioemocional')).toMatchObject({ nivel: 2, dominio: 0 });
    await progress();
    expect((await events('nivel_subido')).map((e) => e.payload)).toEqual([{ habilidad: 'socioemocional', nivel: 2 }]);
    const repasos = await t.db.db.select().from(schema.repasos);
    expect(repasos.map((r) => [r.ronda, r.venceEn.toISOString()]).sort()).toEqual([
      [1, '2026-12-16T05:00:00.000Z'],
      [2, '2026-12-24T05:00:00.000Z'],
      [3, '2027-01-20T05:00:00.000Z'],
    ]);

    // Antes de tiempo no se puede; de otra persona, 404.
    const r1 = repasos.find((r) => r.ronda === 1)!;
    const body = { respuestas: [{ preguntaId: 'u1-q1', opcion: 1 }] };
    expect((await call(laura, 'POST', `/api/me/repasos/${r1.id}`, body)).statusCode).toBe(409);
    t.clock.now = new Date('2026-12-16T15:00:00.000Z'); // miércoles 10:00 en Bogotá
    const hoy = await progress();
    expect(hoy.repasosHoy).toHaveLength(1);
    expect(hoy.repasosHoy[0]).toMatchObject({ id: r1.id, unitId: SEED.units[0], habilidad: 'socioemocional', duracionMin: 1 });
    expect(JSON.stringify(hoy.repasosHoy)).not.toMatch(/correcta/);
    expect((await call(as(SEED.users.andres), 'POST', `/api/me/repasos/${r1.id}`, body)).statusCode).toBe(404);

    const ok = RepasoAnswerResponse.parse((await call(as(SEED.users.laura), 'POST', `/api/me/repasos/${r1.id}`, body)).json());
    expect(ok).toMatchObject({ aciertos: 1, total: 1, xpGanada: 10, correctas: [{ preguntaId: 'u1-q1', opcion: 1 }] });
    expect(ok.racha).toMatchObject({ dias: 1, mejor: 1, hoyHecho: true });
    const again = RepasoAnswerResponse.parse((await call(as(SEED.users.laura), 'POST', `/api/me/repasos/${r1.id}`, body)).json());
    expect(again.xpGanada).toBe(0);
    const after = await progress();
    expect(after.xp).toBe(60);
    expect(after.repasosHoy).toEqual([]);
    expect((await events('repaso_completado')).map((e) => e.payload)).toEqual([{ unitId: SEED.units[0], aciertos: 1, total: 1 }]);
  });

  it('certificado: vence a los 12 meses y trae la insignia; vencido deja de estar vigente', async () => {
    const { laura, call, progress, practice } = await setup();
    for (const c of [SEED.cases.empatia, SEED.cases.claridad, SEED.cases.informacion]) await practice(c);
    const r = await call(laura, 'POST', `/api/certificates/${SEED.route}`);
    expect(r.statusCode).toBe(201);
    const { certificado } = CertificateResponse.parse(r.json());
    const emitido = new Date(certificado.emitidoEn);
    const vence = new Date(emitido);
    vence.setUTCMonth(vence.getUTCMonth() + 12);
    expect(certificado).toMatchObject({ venceEn: vence.toISOString(), vigente: true });
    const verify = async () => CertificateVerifyResponse.parse((await t.app.inject({ method: 'GET', url: `/api/certificates/${certificado.codigo}/verificar` })).json());
    expect(await verify()).toMatchObject({ venceEn: vence.toISOString(), vigente: true });
    expect((await progress()).insignia).toMatchObject({ nombre: 'Cuidador de la Confianza', certificateId: certificado.id, codigo: certificado.codigo, vigente: true });

    t.clock.now = new Date(vence.getTime() + 1000);
    expect((await verify()).vigente).toBe(false);
    expect((await progress()).insignia?.vigente).toBe(false);
  });
});

describe('ruta por habilidades', () => {
  it('cada unidad trae su habilidad y su nivel', async () => {
    const { laura, call } = await setup();
    const r = MyRouteResponse.parse((await call(laura, 'GET', '/api/me/route')).json());
    expect(r.unidades.map((u) => [u.unidad.habilidad, u.unidad.nivel])).toEqual([
      ['socioemocional', 1],
      ['tecnica', 1],
      ['tecnica', 1],
      ['tecnica', 2],
      ['socioemocional', 2],
    ]);
  });
});

describe('sesiones', () => {
  it('emiten sesion_iniciada y sesion_calificada una vez; el id es de quien la abrió', async () => {
    const { laura, call, events } = await setup();
    const start = { sesionId: 'ses-1', tipo: 'leccion', dispositivo: 'movil', refId: lessonId(1, 1) };
    expect(OkResponse.parse((await call(laura, 'POST', '/api/me/sesiones', start)).json())).toEqual({ ok: true });
    expect((await call(laura, 'POST', '/api/me/sesiones', start)).statusCode).toBe(200);
    const andres = await login(t, SEED.emails.andres);
    expect((await call(andres, 'POST', '/api/me/sesiones', start)).statusCode).toBe(409);
    expect((await call(andres, 'POST', '/api/me/sesiones/ses-1/calificar', { puntaje: 5 })).statusCode).toBe(404);
    expect((await call(laura, 'POST', '/api/me/sesiones/ses-1/calificar', { puntaje: 9 })).statusCode).toBe(400);
    expect((await call(laura, 'POST', '/api/me/sesiones/ses-1/calificar', { puntaje: 4 })).statusCode).toBe(200);
    expect((await call(laura, 'POST', '/api/me/sesiones/ses-1/calificar', { puntaje: 2 })).statusCode).toBe(200);
    expect((await events('sesion_iniciada')).map((e) => e.payload)).toEqual([{ sesionId: 'ses-1', tipo: 'leccion', dispositivo: 'movil' }]);
    expect((await events('sesion_calificada')).map((e) => e.payload)).toEqual([{ sesionId: 'ses-1', tipo: 'leccion', puntaje: 4 }]);
    // Las sesiones no dan XP.
    expect(await t.db.db.select().from(schema.xpLedger)).toEqual([]);
  });
});

describe('recordatorio y puntos', () => {
  it('PUT /me/recordatorio valida el horario 07:00–16:30', async () => {
    const { laura, call, progress } = await setup();
    const prefs = { activo: true, hora: '09:00', canal: 'correo', dias: [1, 3, 5] };
    expect(ReminderPrefs.parse((await call(laura, 'PUT', '/api/me/recordatorio', prefs)).json())).toEqual(prefs);
    expect((await call(laura, 'PUT', '/api/me/recordatorio', { ...prefs, hora: '17:00' })).statusCode).toBe(400);
    expect((await progress()).recordatorio).toEqual(prefs);
  });

  it('GET /puntos con sesión', async () => {
    const { laura, call } = await setup();
    expect((await t.app.inject({ method: 'GET', url: '/api/puntos' })).statusCode).toBe(401);
    expect(PuntosResponse.parse((await call(laura, 'GET', '/api/puntos')).json()).puntos.length).toBeGreaterThan(0);
  });

  it('recordatoriosPendientes: por correo en el horario, una sola vez por repaso', async () => {
    const { laura, call, practice } = await setup();
    await practice(SEED.cases.empatia);
    await call(laura, 'PUT', '/api/me/recordatorio', { activo: true, hora: '09:00', canal: 'correo', dias: [1, 2, 3, 4, 5, 6] });
    const antes = t.outbox.length;
    t.clock.now = new Date('2026-12-16T13:00:00.000Z'); // 08:00 en Bogotá: antes de su hora
    expect(await enviarRecordatorios(t.deps, silent, 'http://localhost:5173')).toMatchObject({ enviados: 0 });
    t.clock.now = new Date('2026-12-16T15:00:00.000Z');
    expect(await enviarRecordatorios(t.deps, silent, 'http://localhost:5173')).toMatchObject({ enviados: 1 });
    expect(await enviarRecordatorios(t.deps, silent, 'http://localhost:5173')).toMatchObject({ enviados: 0 });
    expect(t.outbox.slice(antes).map((m) => m.to)).toEqual([SEED.emails.laura]);
  });
});
