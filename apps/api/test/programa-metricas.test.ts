import { afterEach, describe, expect, it, vi } from 'vitest';
import { MetricasRetoResponse } from '@servigov/contracts';
import { AnaliticaMemoria } from '@servigov/analitica';
import { SEED, createDb, createRepos, schema, seed } from '@servigov/db';
import { DecisionesJev, jevMock } from '@servigov/decisiones';
import { createFuentes } from '@servigov/fuentes';
import { buildApp } from '../src/app';
import type { AppDeps } from '../src/deps';
import { EnvSchema } from '../src/env';
import { createFakeAiServices } from '../src/services/ai';
import { AudioCache } from '../src/services/audio-cache';
import { createMemoryMailer } from '../src/services/mailer';
import { makeApp, sessionCookie, TEST_SECRET, type TestApp } from './helpers';

const URL_METRICAS = '/api/programa/metricas';
const ENLACE = '00000000-0000-4000-8000-0000000000e1';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

/** Igual que `makeApp` pero con variables de entorno propias (ANALITICA_DEMO). */
async function appCon(env: Record<string, string>): Promise<TestApp> {
  const db = createDb();
  await db.migrate();
  await seed(db.db);
  const clock = { now: new Date('2026-12-12T15:00:00.000Z') };
  const mailer = createMemoryMailer();
  const deps: AppDeps = { repos: createRepos(db.db), mailer, ai: createFakeAiServices(), audios: new AudioCache({ now: () => clock.now }), analitica: new AnaliticaMemoria(), decisiones: new DecisionesJev(jevMock, 'mock'), fuentes: createFuentes({ env: {}, modo: 'guardada' }), now: () => clock.now };
  const app = await buildApp({ env: EnvSchema.parse({ NODE_ENV: 'test', SESSION_SECRET: TEST_SECRET, ...env }), deps, logger: false });
  return { app, deps, db, clock, outbox: mailer.outbox, close: async () => { await app.close(); await db.close(); } };
}

const get = (t: TestApp, userId?: string, query = '') =>
  t.app.inject({ method: 'GET', url: `${URL_METRICAS}${query}`, headers: userId ? { cookie: sessionCookie(t.app, userId, t.clock.now) } : {} });

describe('GET /api/programa/metricas', () => {
  it('401 sin sesión; 403 para servidor, mentora y contenido', async () => {
    t = await makeApp();
    expect((await get(t)).statusCode).toBe(401);
    for (const u of [SEED.users.laura, SEED.users.marta, SEED.users.diana]) {
      const r = await get(t, u);
      expect(r.statusCode).toBe(403);
      expect(r.json().error.code).toBe('sin_permiso');
    }
  });

  it('admin: métricas por entidad con los denominadores de Postgres y sin datos personales', async () => {
    t = await makeApp();
    const { entityId } = { entityId: SEED.entity };
    await t.deps.analitica.registrarLote([
      { id: 'm-1', userId: SEED.users.laura, entityId, tipo: 'acceso_activado', creadoEn: '2026-12-01T14:00:00.000Z', payload: {} },
      { id: 'm-2', userId: SEED.users.laura, entityId, tipo: 'sesion_iniciada', creadoEn: '2026-12-02T14:00:00.000Z', payload: { sesionId: 's1', tipo: 'leccion', dispositivo: 'movil' } },
      { id: 'm-3', userId: SEED.users.laura, entityId, tipo: 'sesion_calificada', creadoEn: '2026-12-02T14:10:00.000Z', payload: { sesionId: 's1', tipo: 'leccion', puntaje: 5 } },
      { id: 'm-4', userId: SEED.users.laura, entityId, tipo: 'certificado_emitido', creadoEn: '2026-01-20T14:00:00.000Z', payload: { certificateId: 'c1', routeId: 'r1', validadoPor: 'mentora-1' } },
    ]);
    const r = await get(t, SEED.users.carlos);
    expect(r.statusCode).toBe(200);
    const body = MetricasRetoResponse.parse(r.json());
    expect(body).toMatchObject({ fuente: 'memoria', anio: 2026, corte: '2026-12-12T15:00:00.000Z', datosDeEjemplo: false });
    const propia = body.entidades.find((e) => e.entityId === SEED.entity)!;
    expect(propia.servidores).toBeGreaterThan(0);
    expect(propia.acceso).toMatchObject({ conAcceso: 1, primeraLeccionHoras: 24 });
    expect(propia.uso).toMatchObject({ activos30d: 1, activos7d: 0 });
    expect(propia.satisfaccion).toEqual({ promedio: 5, satisfechosPct: 100, calificaciones: 1 });
    expect(propia.recertificacion).toEqual({ vigentes: 1, porVencer: 1, vencidos: 0 });
    expect(body.entidades.find((e) => e.entityId === SEED.otherEntity)).toMatchObject({ servidores: 0, acceso: { activaronPct: null } });
    expect(JSON.stringify(body)).not.toMatch(/@|Laura|Andrés/);
  });

  it('año pedido: 2025 corta al 31-dic en Bogotá; año inválido 400', async () => {
    t = await makeApp();
    const r = await get(t, SEED.users.carlos, '?anio=2025');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ anio: 2025, corte: '2026-01-01T04:59:59.999Z' });
    for (const q of ['?anio=1999', '?anio=dos']) expect((await get(t, SEED.users.carlos, q)).statusCode).toBe(400);
  });

  it('si la analítica falla: 503 analitica_no_disponible', async () => {
    const analitica = new AnaliticaMemoria();
    vi.spyOn(analitica, 'metricasReto').mockRejectedValue(new Error('ClickHouse caído'));
    t = await makeApp({ analitica });
    const r = await get(t, SEED.users.carlos);
    expect(r.statusCode).toBe(503);
    expect(r.json().error.code).toBe('analitica_no_disponible');
  });
});

describe('GET /api/programa/metricas con ANALITICA_DEMO=1', () => {
  it('admin: 61 entidades de ejemplo marcadas como tal', async () => {
    t = await appCon({ ANALITICA_DEMO: '1' });
    const body = MetricasRetoResponse.parse((await get(t, SEED.users.carlos)).json());
    expect(body.datosDeEjemplo).toBe(true);
    expect(body.entidades).toHaveLength(61);
    expect(body.entidades.every((e) => e.entityId.startsWith('demo-'))).toBe(true);
    expect(body.totales.servidores).toBe(2000);
    expect(body.totales.recertificacion.vencidos).toBeGreaterThan(0);
    expect(body.totales.recertificacion.porVencer).toBeGreaterThan(0);
  });

  it('enlace: solo una entidad de ejemplo, también en los totales', async () => {
    t = await appCon({ ANALITICA_DEMO: '1' });
    await t.db.db.insert(schema.users).values({ id: ENLACE, entityId: SEED.entity, email: 'enlace@tramites.example', nombre: 'Enlace Ficticio', rol: 'enlace', canal: 'presencial' });
    const body = MetricasRetoResponse.parse((await get(t, ENLACE)).json());
    expect(body.datosDeEjemplo).toBe(true);
    expect(body.entidades).toHaveLength(1);
    expect(body.totales.servidores).toBe(body.entidades[0]!.servidores);
    expect(body.totales.entidades).toBe(1);
  });
});
