import type { User } from '@servigov/contracts';
import { z } from 'zod';
import type { AppDeps } from '../deps';
import { scopedEntityId } from '../domain/scope';
import { HttpError } from '../http';

const ScopeQuery = z.object({ entityId: z.string().trim().min(1).optional() });

/**
 * Entidad de un endpoint de administración con query: la de la sesión por defecto; `admin`
 * (equipo del programa) puede pedir otra con `?entityId=`. Otro rol pidiendo otra entidad: 403.
 * Entidad inexistente: 404.
 */
export async function entityFromQuery(deps: AppDeps, user: User, query: unknown): Promise<string> {
  const parsed = ScopeQuery.safeParse(query ?? {});
  const entityId = scopedEntityId(user, parsed.success ? parsed.data.entityId : undefined);
  if (!entityId) throw new HttpError(403, 'otra_entidad', 'Solo el equipo del programa consulta otras entidades');
  if (entityId !== user.entityId) {
    const entity = await deps.repos.getEntity(entityId).catch(() => null);
    if (!entity) throw new HttpError(404, 'entidad_no_encontrada', 'No encontramos esa entidad');
  }
  return entityId;
}
