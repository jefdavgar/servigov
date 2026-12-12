import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProgramDashboardResponse } from '@servigov/contracts';
import { AnaliticaMemoria, type Analitica } from '@servigov/analitica';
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

const URL_TABLERO = '/api/programa/tablero';
const ENLACE = '00000000-0000-4000-8000-0000000000e1';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

/** Igual que `makeApp` pero con variables de entorno propias (ANALITICA_DEMO). */
async function appCon(env: Record<string, string>, over: Partial<AppDeps> = {}): Promise<TestApp> {
  const db = createDb();
  await db.migrate();
  await seed(db.db);
  const clock = { now: new Date('2026-12-12T15:00:00.000Z') };
  const mailer = createMemoryMailer();
  const deps: AppDeps = { repos: createRepos(db.db), mailer, ai: createFakeAiServices(), audios: new AudioCache({ now: () => clock.now }), analitica: new AnaliticaMemoria(), decisiones: new DecisionesJev(jevMock, 'mock'), fuentes: createFuentes({ env: {}, modo: 'guardada' }), now: () => clock.now, ...over };
  const app = await buildApp({ env: EnvSchema.parse({ NODE_ENV: 'test', SESSION_SECRET: TEST_SECRET, ...env }), deps, logger: false });
  return { app, deps, db, clock, outbox: mailer.outbox, close: async () => { await app.close(); await db.close(); } };
}

/** Enlace de la entidad de la semilla, 3 puntos y dos servidores más que atienden en dos de ellos (4 servidores). */
async function prepararDatos(t: TestApp) {
  const puntos = await t.db.db.insert(schema.puntos).values([
    { nombre: 'SuperCADE Uno (ficticio)', tipo: 'supercade' },
    { nombre: 'CADE Dos (ficticio)', tipo: 'cade' },
    { nombre: 'CADE Tres (ficticio)', tipo: 'cade' },
  ]).returning({ id: schema.puntos.id });
  await t.db.db.insert(schema.users).values([
    { id: ENLACE, entityId: SEED.entity, email: 'enlace@tramites.example', nombre: 'Enlace Ficticio', rol: 'enlace', canal: 'presencial', puntoId: puntos[2]!.id },
    { entityId: SEED.entity, email: 'serv.uno@tramites.example', nombre: 'Servidor Uno', rol: 'servidor', canal: 'presencial', puntoId: puntos[0]!.id },
    { entityId: SEED.entity, email: 'serv.dos@tramites.example', nombre: 'Servidor Dos', rol: 'servidor', canal: 'presencial', puntoId: puntos[1]!.id },
  ]);
}
const get = (t: TestApp, userId?: string, query = '') =>
  t.app.inject({ method: 'GET', url: `${URL_TABLERO}${query}`, headers: userId ? { cookie: sessionCookie(t.app, userId, t.clock.now) } : {} });

describe('GET /api/programa/tablero: permisos', () => {
  it('401 sin sesión; 403 para servidor, mentora y contenido', async () => {
    t = await makeApp();
    expect((await get(t)).statusCode).toBe(401);
    for (const u of [SEED.users.laura, SEED.users.marta, SEED.users.diana]) {
      const r = await get(t, u);
      expect(r.statusCode).toBe(403);
      expect(r.json().error.code).toBe('sin_permiso');
    }
  });

  it('admin ve todas las entidades; denominadores desde Postgres', async () => {
    t = await makeApp();
    await prepararDatos(t);
    await t.deps.analitica.registrar({ id: 'ev-acc-1', userId: SEED.users.laura, entityId: SEED.entity, tipo: 'acceso_activado', creadoEn: '2026-12-01T14:00:00.000Z', payload: {} });
    const r = await get(t, SEED.users.carlos);
    expect(r.statusCode).toBe(200);
    const body = ProgramDashboardResponse.parse(r.json());
    expect(body).toMatchObject({ fuente: 'memoria', anio: 2026, corte: '2026-12-12T15:00:00.000Z', datosDeEjemplo: false });
    // El seed carga además las entidades de content/programa (sin servidores).
    expect(body.entidades.map((e) => e.entityId)).toEqual(expect.arrayContaining([SEED.entity, SEED.otherEntity]));
    const propia = body.entidades.find((e) => e.entityId === SEED.entity)!;
    expect(propia).toMatchObject({ servidores: 4, accesoPct: 25, meta: 1, graduadosVigentes: 0 });
    // La otra entidad solo tiene una mentora: sin servidores
    expect(body.entidades.find((e) => e.entityId === SEED.otherEntity)).toMatchObject({ servidores: 0, meta: 0, accesoPct: null, estado: 'rezagada' });
    expect(body.totales).toMatchObject({ servidores: 4, entidades: body.entidades.length });
    expect(body.totales.puntos).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(body)).not.toMatch(/@|Laura|Andrés/);
  });

  it('enlace ve solo su entidad: filas, totales y puntos de sus servidores', async () => {
    t = await makeApp();
    await prepararDatos(t);
    const r = await get(t, ENLACE);
    expect(r.statusCode).toBe(200);
    const body = ProgramDashboardResponse.parse(r.json());
    expect(body.entidades.map((e) => e.entityId)).toEqual([SEED.entity]);
    // El punto del enlace no cuenta: solo donde atienden sus servidores
    expect(body.totales).toMatchObject({ servidores: 4, entidades: 1, puntos: 2 });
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
    vi.spyOn(analitica, 'tableroPrograma').mockRejectedValue(new Error('ClickHouse caído'));
    t = await makeApp({ analitica });
    const r = await get(t, SEED.users.carlos);
    expect(r.statusCode).toBe(503);
    expect(r.json().error.code).toBe('analitica_no_disponible');
  });
});

describe('GET /api/programa/tablero con ANALITICA_DEMO=1', () => {
  it('admin: 61 entidades de ejemplo (en memoria) y datosDeEjemplo', async () => {
    t = await appCon({ ANALITICA_DEMO: '1' });
    await prepararDatos(t);
    const r = await get(t, SEED.users.carlos);
    expect(r.statusCode).toBe(200);
    const body = ProgramDashboardResponse.parse(r.json());
    expect(body).toMatchObject({ datosDeEjemplo: true, fuente: 'memoria' });
    expect(body.entidades).toHaveLength(61);
    expect(body.entidades.every((e) => e.entityId.startsWith('demo-'))).toBe(true);
    expect(body.totales).toMatchObject({ servidores: 2000, entidades: 61, puntos: 20 });
    expect(new Set(body.entidades.map((e) => e.estado))).toEqual(new Set(['en_meta', 'en_camino', 'rezagada']));
  });

  it('enlace: una sola entidad de ejemplo, también en los totales', async () => {
    t = await appCon({ ANALITICA_DEMO: '1' });
    await prepararDatos(t);
    const body = ProgramDashboardResponse.parse((await get(t, ENLACE)).json());
    expect(body.datosDeEjemplo).toBe(true);
    expect(body.entidades).toHaveLength(1);
    expect(body.entidades[0]!.entityId).toMatch(/^demo-ent-\d\d$/);
    expect(body.totales.servidores).toBe(body.entidades[0]!.servidores);
    expect(body.totales.entidades).toBe(1);
  });

  it('con ClickHouse consulta la analítica configurada (donde se cargó la demo) con las entidades demo-', async () => {
    const llamadas: Parameters<Analitica['tableroPrograma']>[0][] = [];
    const memoria = new AnaliticaMemoria();
    const ch = Object.assign(Object.create(memoria) as Analitica, {
      modo: 'clickhouse' as const,
      tableroPrograma: async (o: Parameters<Analitica['tableroPrograma']>[0]) => {
        llamadas.push(o);
        return { ...(await memoria.tableroPrograma(o)), fuente: 'clickhouse' as const };
      },
    });
    t = await appCon({ ANALITICA_DEMO: '1' }, { analitica: ch });
    const body = ProgramDashboardResponse.parse((await get(t, SEED.users.carlos)).json());
    expect(body).toMatchObject({ fuente: 'clickhouse', datosDeEjemplo: true });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]!.entidades).toHaveLength(61);
    expect(llamadas[0]!.datosDeEjemplo).toBe(true);
  });

  it('sin ANALITICA_DEMO los datos de ejemplo no aparecen', async () => {
    t = await appCon({ ANALITICA_DEMO: '0' });
    const body = (await get(t, SEED.users.carlos)).json();
    expect(body.datosDeEjemplo).toBe(false);
    expect(body.entidades.some((e: { entityId: string }) => e.entityId.startsWith('demo-'))).toBe(false);
  });
});
