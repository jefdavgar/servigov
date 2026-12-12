import { AnaliticaMemoria } from '@servigov/analitica';
import { DecisionesJev, jevMock } from '@servigov/decisiones';
import { createFuentes } from '@servigov/fuentes';
import { createDb, createRepos, seed, type DbHandle } from '@servigov/db';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import type { AppDeps } from '../src/deps';
import { EnvSchema } from '../src/env';
import { createFakeAiServices } from '../src/services/ai';
import { AudioCache } from '../src/services/audio-cache';
import { resyncAnalytics } from '../src/services/eventos';
import { createMemoryMailer, type MailMessage } from '../src/services/mailer';

export const TEST_SECRET = 'secreto-de-pruebas-0123456789abcdef';

export interface TestApp {
  app: FastifyInstance;
  deps: AppDeps;
  db: DbHandle;
  clock: { now: Date };
  outbox: MailMessage[];
  close(): Promise<void>;
}

/** App completa contra PGlite en memoria con la demo sembrada y reloj controlable. */
export async function makeApp(over: Partial<AppDeps> = {}, envOver: Record<string, string> = {}): Promise<TestApp> {
  const db = createDb();
  await db.migrate();
  await seed(db.db);
  const clock = { now: new Date('2026-12-12T15:00:00.000Z') };
  const mailer = createMemoryMailer();
  const deps: AppDeps = { repos: createRepos(db.db), mailer, ai: createFakeAiServices(), audios: new AudioCache({ now: () => clock.now }), analitica: new AnaliticaMemoria(), decisiones: new DecisionesJev(jevMock, 'mock'), fuentes: createFuentes({ env: {}, modo: 'guardada' }), now: () => clock.now, ...over };
  const env = EnvSchema.parse({ NODE_ENV: 'test', SESSION_SECRET: TEST_SECRET, ...envOver });
  const app = await buildApp({ env, deps, logger: false });
  await resyncAnalytics(deps, app.log);
  return {
    app,
    deps,
    db,
    clock,
    outbox: mailer.outbox,
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

/** Cookie de sesión tal como la pone la API (para pruebas que no pasan por el código). */
export function sessionCookie(app: FastifyInstance, userId: string, now: Date): string {
  const value = app.signCookie(`${userId}.${now.getTime() + 60 * 60 * 1000}`);
  return `sg_sesion=${encodeURIComponent(value)}`;
}

/** Código que llegó en el último correo a `to`. */
export function lastCode(outbox: MailMessage[], to: string): string {
  const msg = [...outbox].reverse().find((m) => m.to === to);
  const code = msg?.subject.match(/\d{6}/)?.[0];
  if (!code) throw new Error(`No hay código para ${to}`);
  return code;
}

/** Entra con código (flujo real) y devuelve la cookie de sesión. */
export async function login(t: TestApp, email: string): Promise<string> {
  await t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { email } });
  const res = await t.app.inject({ method: 'POST', url: '/api/auth/verify', payload: { email, codigo: lastCode(t.outbox, email) } });
  if (res.statusCode !== 200) throw new Error(`login ${email}: ${res.body}`);
  const set = res.cookies.find((c) => c.name === 'sg_sesion');
  return `sg_sesion=${encodeURIComponent(set!.value)}`;
}
