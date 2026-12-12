import { z } from 'zod';
import { ReviewDecision } from './attempt';
import { Id, IsoDateTime } from './common';
import { CRITERIA, CriterionId, Score } from './evaluation';
import { Device, RegulationExerciseId, ReportCategory, SessionKind, Skill, SkillLevel } from './programa';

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

  // ---- programa «Cuidadores de la Confianza» (aditivos) ----
  /** Primera activación de la cuenta (numerador del % de acceso). */
  acceso_activado: z.strictObject({}),
  /** Abrió una actividad corta (uso y recurrencia). */
  sesion_iniciada: z.strictObject({ sesionId: Id, tipo: SessionKind, dispositivo: Device }),
  /** Calificación 1-5 al cerrar una sesión (satisfacción). */
  sesion_calificada: z.strictObject({ sesionId: Id, tipo: SessionKind, puntaje: z.number().int().min(1).max(5) }),
  nivel_subido: z.strictObject({ habilidad: Skill, nivel: SkillLevel }),
  repaso_completado: z.strictObject({ unitId: Id, aciertos: z.number().int().min(0), total: z.number().int().min(1) }),
  /** Apoyo en vivo: solo uso, nunca el contenido de lo que pasó. */
  apoyo_usado: z.strictObject({ ejercicio: RegulationExerciseId.nullable(), completado: z.boolean(), ayudo: z.number().int().min(1).max(3).nullable() }),
  reporte_enviado: z.strictObject({ reportId: Id, categoria: ReportCategory.nullable(), riesgo: z.boolean() }),
  reporte_convertido: z.strictObject({ reportId: Id, caseId: Id }),
  actividad_aprobada: z.strictObject({ activityId: Id }),
  actividad_asistida: z.strictObject({ activityId: Id }),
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
  evento('acceso_activado'),
  evento('sesion_iniciada'),
  evento('sesion_calificada'),
  evento('nivel_subido'),
  evento('repaso_completado'),
  evento('apoyo_usado'),
  evento('reporte_enviado'),
  evento('reporte_convertido'),
  evento('actividad_aprobada'),
  evento('actividad_asistida'),
]);
export type AnalyticsEvent = z.infer<typeof AnalyticsEvent>;
export type AnalyticsEventOf<T extends AnalyticsEventType> = Extract<AnalyticsEvent, { tipo: T }>;
