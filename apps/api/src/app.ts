import Fastify, { type FastifyInstance } from 'fastify';
import type { ApiErrorBody } from '@servigov/contracts';
import type { AppDeps } from './deps';
import type { Env } from './env';
import { registerErrorHandler } from './http';
import { registerSession, sessionSecret } from './plugins/session';
import { activityRoutes } from './routes/actividades';
import { adminUserRoutes } from './routes/admin-users';
import { apoyoRoutes } from './routes/apoyo';
import { authRoutes } from './routes/auth';
import { adminCaseRoutes } from './routes/admin-cases';
import { adminRouteRoutes } from './routes/admin-routes';
import { certificateRoutes } from './routes/certificates';
import { dashboardRoutes } from './routes/dashboard';
import { programaTableroRoutes } from './routes/programa-tablero';
import { lessonRoutes } from './routes/lessons';
import { diagnosticRoutes } from './routes/diagnostic';
import { learnerRouteRoutes } from './routes/learner-route';
import { voiceRoutes } from './routes/voice';
import { healthRoutes } from './routes/health';
import { meRoutes } from './routes/me';
import { practiceRoutes } from './routes/practice';
import { programaRoutes } from './routes/programa';
import { reviewRoutes } from './routes/reviews';
import { reportRoutes } from './routes/reportes';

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

  // Un solo secreto firma la cookie de sesión y los hash de los códigos.
  const secret = sessionSecret(env);
  await registerSession(app, secret, env, deps);
  await app.register(healthRoutes);
  await app.register(async (i) => authRoutes(i, deps, secret));
  await app.register(async (i) => adminUserRoutes(i, deps, env));
  await app.register(async (i) => meRoutes(i, deps));
  await app.register(async (i) => practiceRoutes(i, deps, env));
  await app.register(async (i) => reviewRoutes(i, deps));
  await app.register(async (i) => dashboardRoutes(i, deps));
  await app.register(async (i) => programaTableroRoutes(i, deps, env));
  await app.register(async (i) => diagnosticRoutes(i, deps));
  await app.register(async (i) => learnerRouteRoutes(i, deps));
  await app.register(async (i) => voiceRoutes(i, deps));
  await app.register(async (i) => lessonRoutes(i, deps));
  await app.register(async (i) => certificateRoutes(i, deps, env));
  await app.register(async (i) => adminCaseRoutes(i, deps));
  await app.register(async (i) => adminRouteRoutes(i, deps));
  await app.register(async (i) => activityRoutes(i, deps));
  await app.register(async (i) => apoyoRoutes(i, deps));
  await app.register(async (i) => reportRoutes(i, deps));
  await app.register(async (i) => programaRoutes(i, deps));
  return app;
}
