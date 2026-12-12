import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiErrorBody } from '@servigov/contracts';
import type { AppDeps } from './deps';
import type { Env } from './env';
import { registerErrorHandler } from './http';
import { registerSession } from './plugins/session';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';

export interface AppOptions {
  env: Env;
  deps: AppDeps;
  logger?: boolean;
}

export async function buildApp({ env, deps, logger = env.NODE_ENV === 'development' }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger });
  registerErrorHandler(app);

  app.setNotFoundHandler((req, reply) => {
    const body: ApiErrorBody = { error: { code: 'no_encontrado', message: `No existe ${req.method} ${req.url}` } };
    return reply.code(404).send(body);
  });

  await registerSession(app, env, deps);
  await app.register(healthRoutes);
  await app.register(async (i) => meRoutes(i, deps));
  return app;
}
