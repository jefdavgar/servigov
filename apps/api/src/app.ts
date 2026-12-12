import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import type { ApiErrorBody } from '@servigov/contracts';
import type { AppDeps } from './deps';
import type { Env } from './env';
import { registerErrorHandler } from './http';
import { registerSession, sessionSecret } from './plugins/session';
import { activityRoutes } from './routes/actividades';
import { agendaRoutes } from './routes/agenda';
import { adminUserRoutes } from './routes/admin-users';
import { apoyoRoutes } from './routes/apoyo';
import { authRoutes } from './routes/auth';
import { adminCaseRoutes } from './routes/admin-cases';
import { adminRouteRoutes } from './routes/admin-routes';
import { certificateRoutes } from './routes/certificates';
import { dashboardRoutes } from './routes/dashboard';
import { programaTableroRoutes } from './routes/programa-tablero';
import { programaMetricasRoutes } from './routes/programa-metricas';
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

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8',
};

/** Archivos de la web construida; cualquier otra ruta GET devuelve `index.html` (SPA). Nunca sale de la carpeta. */
export function servirWeb(dir: string) {
  const raiz = resolve(dir);
  return async (url: string, reply: FastifyReply) => {
    const ruta = decodeURIComponent(url.split('?')[0] ?? '/');
    const archivo = resolve(join(raiz, ruta));
    const dentro = archivo.startsWith(raiz + sep);
    const existe = dentro && (await stat(archivo).then((s) => s.isFile(), () => false));
    const final = existe ? archivo : join(raiz, 'index.html');
    const ext = extname(final);
    reply.header('content-type', MIME[ext] ?? 'application/octet-stream');
    reply.header('cache-control', existe && ruta.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    return reply.code(200).send(await readFile(final));
  };
}

export async function buildApp({ env, deps, logger = env.NODE_ENV !== 'test' }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger });
  registerErrorHandler(app);

  const web = env.WEB_DIST ? servirWeb(env.WEB_DIST) : null;
  app.setNotFoundHandler((req, reply) => {
    // Con WEB_DIST la misma API sirve la web (mismo dominio: la cookie de sesión funciona sin CORS).
    if (web && req.method === 'GET' && !req.url.startsWith('/api/')) return web(req.url, reply);
    const body: ApiErrorBody = { error: { code: 'no_encontrado', message: `No existe ${req.method} ${req.url}` } };
    return reply.code(404).send(body);
  });

  // Un solo secreto firma la cookie de sesión y los hash de los códigos.
  const secret = sessionSecret(env);
  await registerSession(app, secret, env, deps);
  await app.register(healthRoutes);
  await app.register(async (i) => authRoutes(i, deps, secret, env.DEMO_CODIGO));
  await app.register(async (i) => adminUserRoutes(i, deps, env));
  await app.register(async (i) => meRoutes(i, deps));
  await app.register(async (i) => practiceRoutes(i, deps, env));
  await app.register(async (i) => reviewRoutes(i, deps));
  await app.register(async (i) => dashboardRoutes(i, deps));
  await app.register(async (i) => programaTableroRoutes(i, deps, env));
  await app.register(async (i) => programaMetricasRoutes(i, deps, env));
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
  await app.register(async (i) => agendaRoutes(i, deps, env));
  return app;
}
