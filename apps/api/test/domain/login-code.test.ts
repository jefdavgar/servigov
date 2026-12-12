import { describe, expect, it } from 'vitest';
import {
  canIssueNewCode,
  checkLoginCode,
  CODE_TTL_MS,
  generateLoginCode,
  hashLoginCode,
  MAX_CODE_ATTEMPTS,
} from '../../src/domain/login-code';
import { NOW } from './fixtures';

const SECRET = 'secreto';
const record = (over: Partial<{ venceEn: Date; usadoEn: Date | null; intentos: number }> = {}) => ({
  codigoHash: hashLoginCode('123456', 'u1', SECRET),
  venceEn: new Date(NOW.getTime() + CODE_TTL_MS),
  usadoEn: null,
  intentos: 0,
  ...over,
});
const check = (code: string, r = record(), now = NOW) => checkLoginCode({ record: r, code, userId: 'u1', secret: SECRET, now });

describe('código de acceso', () => {
  it('6 dígitos con ceros a la izquierda; el hash no contiene el código y depende de la persona', () => {
    expect(generateLoginCode(() => 42)).toBe('000042');
    expect(generateLoginCode()).toMatch(/^\d{6}$/);
    const h = hashLoginCode('123456', 'u1', SECRET);
    expect(h).not.toContain('123456');
    expect(h).not.toBe(hashLoginCode('123456', 'u2', SECRET));
  });

  it('correcto y vigente → ok', () => expect(check('123456')).toBe('ok'));
  it('erróneo → incorrecto', () => expect(check('654321')).toBe('incorrecto'));
  it('vencido (10 min) → vencido, aunque sea el correcto', () =>
    expect(check('123456', record(), new Date(NOW.getTime() + CODE_TTL_MS + 1))).toBe('vencido'));
  it('ya usado → usado', () => expect(check('123456', record({ usadoEn: NOW }))).toBe('usado'));
  it('con el límite de intentos agotado → bloqueado, aunque sea el correcto', () =>
    expect(check('123456', record({ intentos: MAX_CODE_ATTEMPTS }))).toBe('bloqueado'));
  it('sin código emitido → incorrecto', () =>
    expect(checkLoginCode({ record: null, code: '123456', userId: 'u1', secret: SECRET, now: NOW })).toBe('incorrecto'));

  it('no se emite otro código antes de 60 s si el anterior sigue vivo', () => {
    expect(canIssueNewCode(null, NOW)).toBe(true);
    const r = { creadoEn: new Date(NOW.getTime() - 30_000), usadoEn: null, venceEn: record().venceEn, intentos: 0 };
    expect(canIssueNewCode(r, NOW)).toBe(false);
    expect(canIssueNewCode({ ...r, creadoEn: new Date(NOW.getTime() - 61_000) }, NOW)).toBe(true);
    expect(canIssueNewCode({ ...r, usadoEn: NOW }, NOW)).toBe(true);
    expect(canIssueNewCode({ ...r, intentos: MAX_CODE_ATTEMPTS }, NOW)).toBe(true);
  });
});
