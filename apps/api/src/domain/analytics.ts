import {
  ANALYTICS_EVENT_TYPES,
  AnalyticsEvent,
  AnalyticsPayloads,
  type AiEvaluation,
  type AnalyticsEventType,
  type HumanReview,
} from '@servigov/contracts';

/*
 * La tabla `events` de Postgres es la fuente de verdad y guarda el payload completo (puede
 * llevar campos internos, p. ej. `modelo`). La copia a la analítica solo lleva los campos del
 * `AnalyticsEvent` estricto: ids y puntajes, nunca correos ni nombres.
 */

export interface StoredEvent {
  id: string;
  userId: string;
  entityId: string;
  tipo: string;
  payload: Record<string, unknown>;
  creadoEn: string;
}

const isAnalyticsType = (t: string): t is AnalyticsEventType => (ANALYTICS_EVENT_TYPES as string[]).includes(t);

/** Evento de Postgres → `AnalyticsEvent`; null si no es del tablero o no cumple el contrato. */
export function toAnalyticsEvent(e: StoredEvent): AnalyticsEvent | null {
  if (!isAnalyticsType(e.tipo)) return null;
  const keys = Object.keys(AnalyticsPayloads[e.tipo].shape);
  const payload = Object.fromEntries(keys.filter((k) => k in e.payload).map((k) => [k, e.payload[k]]));
  const r = AnalyticsEvent.safeParse({ id: e.id, userId: e.userId, entityId: e.entityId, tipo: e.tipo, creadoEn: e.creadoEn, payload });
  return r.success ? r.data : null;
}

/** Puntajes de la propuesta de la IA por criterio. */
export const iaScores = (e: AiEvaluation) => e.criterios.map((c) => ({ criterio: c.id, puntaje: c.puntaje }));

/** Nota IA (null sin propuesta) y nota de la mentora por criterio. */
export const validatedScores = (r: HumanReview) =>
  r.puntajesFinales.map((p) => ({ criterio: p.criterio, ia: p.puntajeIa, mentora: p.puntajeMentora }));
