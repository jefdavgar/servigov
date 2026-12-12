import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiErrorBody } from '@servigov/contracts';
import type { Env } from './env';
import { healthRoutes } from './routes/health';

export interface AppOptions {
  env: Env;
  logger?: boolean;
}

export async function buildApp({ env, logger = env.NODE_ENV === 'development' }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger });

  app.setNotFoundHandler((req, reply) => {
    const body: ApiErrorBody = { error: { code: 'no_encontrado', message: `No existe ${req.method} ${req.url}` } };
    return reply.code(404).send(body);
  });

  await app.register(healthRoutes);
  return app;
}
