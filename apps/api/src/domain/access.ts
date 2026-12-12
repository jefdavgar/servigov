import type { AccessState } from '@servigov/contracts';

/** La invitación vale 7 días; después el admin la reenvía. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function accessState(input: { ultimoIngresoEn: Date | null; invitadoEn: Date; now: Date }): AccessState {
  if (input.ultimoIngresoEn) return 'activo';
  return input.now.getTime() - input.invitadoEn.getTime() > INVITATION_TTL_MS ? 'vencido' : 'por_activar';
}
