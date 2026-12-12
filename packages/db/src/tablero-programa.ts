import { and, asc, countDistinct, eq, isNotNull, sql } from 'drizzle-orm';
import type { Executor } from './client';
import * as s from './schema';

/**
 * Denominadores del tablero del programa: servidores registrados (rol `servidor`) por entidad y
 * puntos de atención. Con `entityId` (vista del enlace) solo esa entidad y los puntos donde
 * atienden sus servidores; sin él, todas las entidades (también las que aún no tienen servidores)
 * y todos los puntos. Solo conteos: ningún dato de personas.
 */
export async function denominadoresPrograma(
  db: Executor,
  filtro: { entityId?: string } = {},
): Promise<{ entidades: { entityId: string; nombre: string; servidores: number }[]; puntos: number }> {
  const servidores = sql<number>`count(${s.users.id}) filter (where ${s.users.rol} = 'servidor')`.mapWith(Number);
  const entidades = await db
    .select({ entityId: s.entities.id, nombre: s.entities.nombre, servidores })
    .from(s.entities)
    .leftJoin(s.users, eq(s.users.entityId, s.entities.id))
    .where(filtro.entityId ? eq(s.entities.id, filtro.entityId) : undefined)
    .groupBy(s.entities.id, s.entities.nombre)
    .orderBy(asc(s.entities.nombre), asc(s.entities.id));

  const [p] = filtro.entityId
    ? await db
        .select({ n: countDistinct(s.users.puntoId) })
        .from(s.users)
        .where(and(eq(s.users.entityId, filtro.entityId), eq(s.users.rol, 'servidor'), isNotNull(s.users.puntoId)))
    : await db.select({ n: countDistinct(s.puntos.id) }).from(s.puntos);
  return { entidades, puntos: Number(p?.n ?? 0) };
}
