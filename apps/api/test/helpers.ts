import { createDb, createRepos, seed, type DbHandle } from '@servigov/db';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app';
import type { AppDeps } from '../src/deps';
import { EnvSchema } from '../src/env';

export const TEST_SECRET = 'secreto-de-pruebas-0123456789abcdef';

export interface TestApp {
  app: FastifyInstance;
  deps: AppDeps;
  db: DbHandle;
  clock: { now: Date };
  close(): Promise<void>;
}

/** App completa contra PGlite en memoria con la demo sembrada y reloj controlable. */
export async function makeApp(over: Partial<AppDeps> = {}): Promise<TestApp> {
  const db = createDb();
  await db.migrate();
  await seed(db.db);
  const clock = { now: new Date('2026-12-12T15:00:00.000Z') };
  const deps: AppDeps = { repos: createRepos(db.db), now: () => clock.now, ...over };
  const env = EnvSchema.parse({ NODE_ENV: 'test', SESSION_SECRET: TEST_SECRET });
  const app = await buildApp({ env, deps, logger: false });
  return {
    app,
    deps,
    db,
    clock,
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
