import { describe, expect, it } from 'vitest';
import { decodeSession, encodeSession, SESSION_TTL_MS } from '../../src/domain/session';
import { canAccess } from '../../src/domain/roles';
import { NOW } from './fixtures';

describe('sesión', () => {
  it('ida y vuelta; vencida o malformada = sin sesión', () => {
    const v = encodeSession('u-1', NOW);
    expect(decodeSession(v, NOW)).toEqual({ userId: 'u-1' });
    expect(decodeSession(v, new Date(NOW.getTime() + SESSION_TTL_MS + 1))).toBeNull();
    expect(decodeSession('basura', NOW)).toBeNull();
    expect(decodeSession('u-1.abc', NOW)).toBeNull();
  });
});

describe('guardas por rol', () => {
  it('solo los roles permitidos pasan', () => {
    expect(canAccess('mentora', ['mentora'])).toBe(true);
    expect(canAccess('servidor', ['mentora'])).toBe(false);
    expect(canAccess('contenido', ['admin'])).toBe(false);
    expect(canAccess('admin', ['admin'])).toBe(true);
    expect(canAccess('servidor', [])).toBe(true);
  });
});
