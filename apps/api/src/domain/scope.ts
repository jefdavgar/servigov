import type { Role } from '@servigov/contracts';

/**
 * Entidad que consulta un endpoint de administración. Por defecto, la de la sesión. Solo
 * `admin` (equipo del programa, todas las entidades) puede pedir otra con `?entityId=`.
 * null = pidió otra entidad sin ser admin.
 */
export function scopedEntityId(user: { rol: Role; entityId: string }, requested: string | undefined): string | null {
  if (!requested || requested === user.entityId) return user.entityId;
  return user.rol === 'admin' ? requested : null;
}
