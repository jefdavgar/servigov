import type { Executor } from '@servigov/db';
import { toAnalyticsEvent, type StoredEvent } from '../domain/analytics';
import type { AppDeps } from '../deps';

/*
 * Eventos de dominio. 1) Se guardan en `events` de Postgres (fuente de verdad), dentro de la
 * transacción de la petición si la hay. 2) Después del commit se copian a la analítica con el
 * `AnalyticsEvent` estricto. Si la analítica falla, se registra y la petición sigue: nunca la tumba.
 */

export interface Log {
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface NewEvent {
  userId: string;
  entityId: string;
  tipo: string;
  payload?: Record<string, unknown>;
}

/** Guarda en Postgres. Devuelve el evento para copiarlo a la analítica después del commit. */
export async function recordEvent(deps: AppDeps, ex: Executor, ev: NewEvent): Promise<StoredEvent> {
  const payload = ev.payload ?? {};
  const { id, creadoEn } = await deps.repos.addEvent(ex, ev.userId, ev.tipo, payload, deps.now());
  return { id, userId: ev.userId, entityId: ev.entityId, tipo: ev.tipo, payload, creadoEn };
}

/** Copia best effort: nunca lanza. Los eventos que no son del tablero se saltan. */
export async function copyToAnalytics(deps: AppDeps, log: Log, events: readonly StoredEvent[]): Promise<void> {
  const copies = events.map(toAnalyticsEvent).filter((e) => e !== null);
  if (copies.length === 0) return;
  try {
    const r = await deps.analitica.registrarLote(copies);
    if (r.descartados.length) log.warn({ descartados: r.descartados }, 'La analítica descartó eventos');
  } catch (err) {
    log.error({ err }, 'No se pudo copiar a la analítica (el flujo sigue; Postgres tiene el evento)');
  }
}

/** Guarda fuera de una transacción y copia. */
export async function emitEvent(deps: AppDeps, log: Log, ev: NewEvent): Promise<StoredEvent> {
  const stored = await recordEvent(deps, deps.repos.db, ev);
  await copyToAnalytics(deps, log, [stored]);
  return stored;
}

/** Al arrancar: vuelve a copiar todo `events` (idempotente por `id`). La analítica en memoria se reconstruye así. */
export async function resyncAnalytics(deps: AppDeps, log: Log): Promise<number> {
  try {
    const all = await deps.repos.eventsWithEntity();
    await copyToAnalytics(deps, log, all);
    return all.length;
  } catch (err) {
    log.error({ err }, 'No se pudo resincronizar la analítica');
    return 0;
  }
}
