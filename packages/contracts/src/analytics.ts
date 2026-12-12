import { z } from 'zod';
import { ReviewDecision } from './attempt';
import { Id, IsoDateTime } from './common';
import { CRITERIA, CriterionId, Score } from './evaluation';

/*
 * Eventos que la API copia a la analítica (`packages/analitica`: ClickHouse / MotherDuck).
 * Son filas de la tabla `events` (specs §5) con su `id` y la `entityId` del usuario, y un
 * `payload` tipado por `tipo`. Solo ids y puntajes: nunca correos ni nombres (los payloads
 * son estrictos). Postgres sigue siendo la fuente de verdad; la analítica solo lee y copia.
 */

const unaVezCadaCriterio = <T extends { criterio: CriterionId }>(xs: T[], ctx: z.RefinementCtx) => {
  const ids = new Set(xs.map((x) => x.criterio));
  if (ids.size !== xs.length || CRITERIA.some((c) => !ids.has(c))) {
    ctx.addIssue({ code: 'custom', message: 'Cada criterio exactamente una vez' });
  }
};

export const AnalyticsPayloads = {
  /** El servidor quedó inscrito en una ruta (denominador del avance). */
  ruta_asignada: z.strictObject({ routeId: Id }),
  leccion_completada: z.strictObject({ routeId: Id, unitId: Id, lessonId: Id }),
  /** Propuesta de la IA lista para revisión (estado `propuesta_ia`). */
  practica_enviada: z.strictObject({
    attemptId: Id,
    routeId: Id,
    unitId: Id,
    caseId: Id,
    puntajesIa: z
      .array(z.strictObject({ criterio: CriterionId, puntaje: Score }))
      .length(CRITERIA.length)
      .superRefine(unaVezCadaCriterio),
    totalIa: Score,
    confianza: z.number().min(0).max(1),
  }),
  /** El evaluador no produjo nota: el intento va a la bandeja sin propuesta. */
  evaluacion_invalida: z.strictObject({ attemptId: Id, routeId: Id, unitId: Id, caseId: Id }),
  /** La mentora confirmó o ajustó. `ia` es null si no hubo propuesta válida. */
  practica_validada: z.strictObject({
    attemptId: Id,
    routeId: Id,
    unitId: Id,
    mentorId: Id,
    decision: ReviewDecision,
    puntajes: z
      .array(z.strictObject({ criterio: CriterionId, ia: Score.nullable(), mentora: Score }))
      .length(CRITERIA.length)
      .superRefine(unaVezCadaCriterio),
    totalIa: Score.nullable(),
    totalFinal: Score,
  }),
  certificado_solicitado: z.strictObject({ routeId: Id }),
  certificado_emitido: z.strictObject({ certificateId: Id, routeId: Id, validadoPor: Id }),
} as const;

export type AnalyticsEventType = keyof typeof AnalyticsPayloads;
export const ANALYTICS_EVENT_TYPES = Object.keys(AnalyticsPayloads) as AnalyticsEventType[];

const base = { id: Id, userId: Id, entityId: Id, creadoEn: IsoDateTime };
const evento = <T extends AnalyticsEventType>(tipo: T) =>
  z.strictObject({ ...base, tipo: z.literal(tipo), payload: AnalyticsPayloads[tipo] });

export const AnalyticsEvent = z.discriminatedUnion('tipo', [
  evento('ruta_asignada'),
  evento('leccion_completada'),
  evento('practica_enviada'),
  evento('evaluacion_invalida'),
  evento('practica_validada'),
  evento('certificado_solicitado'),
  evento('certificado_emitido'),
]);
export type AnalyticsEvent = z.infer<typeof AnalyticsEvent>;
export type AnalyticsEventOf<T extends AnalyticsEventType> = Extract<AnalyticsEvent, { tipo: T }>;
