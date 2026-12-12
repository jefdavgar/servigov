import { randomBytes } from 'node:crypto';
import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import type { Role, User } from '@servigov/contracts';
import { canAccess } from '../domain/roles';
import { decodeSession, encodeSession, SESSION_COOKIE, SESSION_TTL_MS } from '../domain/session';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError } from '../http';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

/** Secreto de firma: SESSION_SECRET; en desarrollo sin él, uno aleatorio por proceso. */
export const sessionSecret = (env: Env): string => env.SESSION_SECRET ?? randomBytes(32).toString('hex');

export async function registerSession(app: FastifyInstance, env: Env, deps: AppDeps) {
  await app.register(cookie, { secret: sessionSecret(env) });
  app.decorateRequest('user', null);

  app.addHook('onRequest', async (req) => {
    const raw = req.cookies[SESSION_COOKIE];
    if (!raw) return;
    const unsigned = req.unsignCookie(raw);
    if (!unsigned.valid || !unsigned.value) return;
    const s = decodeSession(unsigned.value, deps.now());
    if (!s) return;
    req.user = await deps.repos.getUser(s.userId);
  });

  app.decorateReply('startSession', function (this: FastifyReply, userId: string) {
    return this.setCookie(SESSION_COOKIE, encodeSession(userId, deps.now()), {
      signed: true,
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_TTL_MS / 1000,
    });
  });
  app.decorateReply('endSession', function (this: FastifyReply) {
    return this.clearCookie(SESSION_COOKIE, { path: '/' });
  });
}

declare module 'fastify' {
  interface FastifyReply {
    startSession(userId: string): FastifyReply;
    endSession(): FastifyReply;
  }
}

/** Guarda: exige sesión y, si se dan, uno de los roles. 401 sin sesión, 403 con otro rol. */
export const requireRole =
  (...roles: Role[]): preHandlerAsyncHookHandler =>
  async (req: FastifyRequest) => {
    if (!req.user) throw new HttpError(401, 'sin_sesion', 'Inicia sesión con el código de tu correo');
    if (!canAccess(req.user.rol, roles)) throw new HttpError(403, 'sin_permiso', 'Tu rol no tiene acceso a esta acción');
  };

/** El usuario de la sesión (después de `requireRole`). */
export const currentUser = (req: FastifyRequest): User => {
  if (!req.user) throw new HttpError(401, 'sin_sesion', 'Inicia sesión con el código de tu correo');
  return req.user;
};
