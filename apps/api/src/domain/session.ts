/**
 * Contenido de la cookie de sesión: `<userId>.<venceMs>`. La cookie va firmada con
 * SESSION_SECRET (@fastify/cookie), httpOnly; aquí solo se arma y se lee.
 */
export const SESSION_COOKIE = 'sg_sesion';
/** 12 horas: una jornada; equipos compartidos en ventanilla. */
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export const encodeSession = (userId: string, now: Date): string => `${userId}.${now.getTime() + SESSION_TTL_MS}`;

export function decodeSession(value: string, now: Date): { userId: string } | null {
  const dot = value.lastIndexOf('.');
  if (dot <= 0) return null;
  const exp = Number(value.slice(dot + 1));
  if (!Number.isSafeInteger(exp) || exp < now.getTime()) return null;
  return { userId: value.slice(0, dot) };
}
