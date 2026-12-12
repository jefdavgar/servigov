import type { Role } from '@servigov/contracts';

/** Lista vacía = cualquier persona con sesión. */
export const canAccess = (role: Role, allowed: readonly Role[]): boolean => allowed.length === 0 || allowed.includes(role);
