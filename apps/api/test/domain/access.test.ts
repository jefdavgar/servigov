import { describe, expect, it } from 'vitest';
import { accessState, INVITATION_TTL_MS } from '../../src/domain/access';
import { NOW } from './fixtures';

describe('estado de acceso de un invitado', () => {
  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  it('activo si ya entró; por activar con invitación vigente; vencido si expiró', () => {
    expect(accessState({ ultimoIngresoEn: ago(1000), invitadoEn: ago(INVITATION_TTL_MS * 3), now: NOW })).toBe('activo');
    expect(accessState({ ultimoIngresoEn: null, invitadoEn: ago(INVITATION_TTL_MS - 1), now: NOW })).toBe('por_activar');
    expect(accessState({ ultimoIngresoEn: null, invitadoEn: ago(INVITATION_TTL_MS + 1), now: NOW })).toBe('vencido');
  });
});
