import { describe, expect, it } from 'vitest';
import { Timestamp } from '@servigov/contracts';
import { elapsedTimestamp } from '../src/domain/chat';

describe('marca m:ss de los mensajes', () => {
  it('una lección retomada días después no rompe el contrato', () => {
    const t = elapsedTimestamp('2026-12-09T08:00:00.000Z', new Date('2026-12-12T23:00:00.000Z'));
    expect(t).toBe('999:59');
    expect(Timestamp.safeParse(t).success).toBe(true);
    // Lo ya guardado con más minutos también se acepta.
    expect(Timestamp.safeParse('4741:47').success).toBe(true);
    expect(elapsedTimestamp('2026-12-12T23:00:00.000Z', new Date('2026-12-12T23:01:05.000Z'))).toBe('1:05');
  });
});
