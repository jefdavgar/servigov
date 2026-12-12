import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/** El código vence a los 10 minutos. */
export const CODE_TTL_MS = 10 * 60 * 1000;
/** Intentos fallidos antes de inutilizar el código. */
export const MAX_CODE_ATTEMPTS = 5;
/** Espera mínima para pedir otro código mientras el anterior sigue vivo. */
export const CODE_RESEND_MS = 60 * 1000;

export type CodeCheck = 'ok' | 'incorrecto' | 'vencido' | 'usado' | 'bloqueado';

export interface StoredCode {
  codigoHash: string;
  venceEn: Date;
  usadoEn: Date | null;
  intentos: number;
}

export const generateLoginCode = (rand: () => number = () => randomInt(0, 1_000_000)): string =>
  String(rand()).padStart(6, '0');

/** HMAC-SHA256 ligado a la persona: el mismo código de otra persona no sirve. */
export const hashLoginCode = (code: string, userId: string, secret: string): string =>
  createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');

export function checkLoginCode(input: {
  record: StoredCode | null;
  code: string;
  userId: string;
  secret: string;
  now: Date;
}): CodeCheck {
  const { record, code, userId, secret, now } = input;
  if (!record) return 'incorrecto';
  if (record.usadoEn) return 'usado';
  if (record.intentos >= MAX_CODE_ATTEMPTS) return 'bloqueado';
  if (record.venceEn.getTime() < now.getTime()) return 'vencido';
  const a = Buffer.from(hashLoginCode(code, userId, secret), 'hex');
  const b = Buffer.from(record.codigoHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b) ? 'ok' : 'incorrecto';
}

/** Freno de reenvío: un código vivo de hace menos de 60 s no se reemplaza. */
export function canIssueNewCode(last: (Omit<StoredCode, 'codigoHash'> & { creadoEn: Date }) | null, now: Date): boolean {
  if (!last || last.usadoEn || last.intentos >= MAX_CODE_ATTEMPTS) return true;
  if (last.venceEn.getTime() < now.getTime()) return true;
  return now.getTime() - last.creadoEn.getTime() >= CODE_RESEND_MS;
}
