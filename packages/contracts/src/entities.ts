import { z } from 'zod';
import { AttemptState, ReviewDecision } from './attempt';
import { ChatMessage } from './chat';
import { Channel, Id, IsoDateTime, Mode, Role, WorkEmail } from './common';
import { AiEvaluation, CRITERIA, CriterionId, Score } from './evaluation';

// Ojo: `programa.ts` importa de aquí; aquí solo se repiten los enums para no crear un ciclo.
const SkillRef = z.enum(['tecnica', 'socioemocional', 'estrategica']);

/*
 * Entidades de specs §5 en camelCase. Los nombres de campo siguen la spec (español
 * donde la spec está en español). Son la forma en que viajan por la API; la capa de
 * datos (`packages/db`) mapea a columnas snake_case.
 */

export const Entity = z.object({
  id: Id,
  nombre: z.string().min(1),
  codigoSigep: z.string().nullable(),
});
export type Entity = z.infer<typeof Entity>;

export const User = z.object({
  id: Id,
  entityId: Id,
  email: WorkEmail,
  nombre: z.string().min(1),
  rol: Role,
  canal: Channel,
  mentorId: Id.nullable(),
  /** Aditivo (programa): punto de la red CADE donde atiende. */
  puntoId: Id.nullable().optional(),
});
export type User = z.infer<typeof User>;

/** Solo servidor: nunca sale por la API. */
export const LoginCode = z.object({
  userId: Id,
  codigoHash: z.string(),
  venceEn: IsoDateTime,
  usadoEn: IsoDateTime.nullable(),
});
export type LoginCode = z.infer<typeof LoginCode>;

export const Route = z.object({
  id: Id,
  entityId: Id,
  nombre: z.string().min(1),
  canal: Channel,
  diagnosticoActivo: z.boolean(),
  /** Puntaje validado mínimo (0-100) para dar por lograda una unidad. */
  umbral: Score,
});
export type Route = z.infer<typeof Route>;

export const Unit = z.object({
  id: Id,
  titulo: z.string().min(1),
  criterioPrincipal: CriterionId,
  orden: z.number().int().min(0),
  /** Aditivo (programa): habilidad y nivel (1-3) de la unidad. */
  habilidad: SkillRef.optional(),
  nivel: z.number().int().min(1).max(3).optional(),
});
export type Unit = z.infer<typeof Unit>;

export const RouteUnit = z.object({
  routeId: Id,
  unitId: Id,
  orden: z.number().int().min(0),
  obligatoria: z.boolean(),
});
export type RouteUnit = z.infer<typeof RouteUnit>;

export const LessonType = z.enum(['video', 'clase', 'quiz', 'practica']);
export type LessonType = z.infer<typeof LessonType>;

export const Lesson = z.object({
  id: Id,
  unitId: Id,
  tipo: LessonType,
  titulo: z.string().min(1),
  /** Forma libre por tipo (video: url y pausas; quiz: preguntas; clase: guion de Sofía). */
  contenido: z.record(z.string(), z.unknown()),
});
export type Lesson = z.infer<typeof Lesson>;

export const Case = z.object({
  id: Id,
  unitId: Id,
  titulo: z.string().min(1),
  /** Ciudadano simulado: nombre ficticio y rasgos. Siempre se presenta como IA. */
  personaSimulada: z.string().min(1),
  situacion: z.string().min(1),
  objetivo: z.string().min(1),
  vozId: z.string().nullable(),
  /** Aditivo (programa): ficha oficial en bogota.gov.co (Croma solo complementa). */
  tramite: z.object({ nombre: z.string().min(1), url: z.url(), fuente: z.enum(['bogota.gov.co', 'croma']) }).nullable().optional(),
});
export type Case = z.infer<typeof Case>;

export const EnrollmentState = z.enum(['activa', 'completada', 'pausada']);
export type EnrollmentState = z.infer<typeof EnrollmentState>;

export const Enrollment = z.object({
  userId: Id,
  routeId: Id,
  unidadesSaltadas: z.array(Id),
  estado: EnrollmentState,
});
export type Enrollment = z.infer<typeof Enrollment>;

export const Attempt = z
  .object({
    id: Id,
    userId: Id,
    lessonId: Id.nullable(),
    caseId: Id.nullable(),
    modo: Mode,
    transcripcion: z.array(ChatMessage),
    audioUrl: z.url().nullable(),
    estado: AttemptState,
    creadoEn: IsoDateTime,
  })
  .refine((a) => (a.lessonId === null) !== (a.caseId === null), {
    message: 'Un intento es de una lección o de un caso, no de ambos',
    path: ['caseId'],
  });
export type Attempt = z.infer<typeof Attempt>;

export const AiEvaluationRecord = z.object({
  attemptId: Id,
  evaluacion: AiEvaluation,
  modelo: z.string().min(1),
  versionRubrica: z.string().min(1),
  creadoEn: IsoDateTime,
});
export type AiEvaluationRecord = z.infer<typeof AiEvaluationRecord>;

export const PlanItem = z.object({
  texto: z.string().trim().min(1),
  unitId: Id.optional(),
  lessonId: Id.optional(),
});
export type PlanItem = z.infer<typeof PlanItem>;

/** Nota IA y nota mentora por criterio (se guarda siempre, también al confirmar). */
export const CriterionAdjustment = z.object({
  criterio: CriterionId,
  /** null cuando no hubo propuesta válida de la IA (`evaluacion_invalida`). */
  puntajeIa: Score.nullable(),
  puntajeMentora: Score,
});
export type CriterionAdjustment = z.infer<typeof CriterionAdjustment>;

export const HumanReview = z.object({
  attemptId: Id,
  mentorId: Id,
  decision: ReviewDecision,
  puntajesFinales: z.array(CriterionAdjustment).length(CRITERIA.length),
  totalFinal: Score,
  /** Obligatorio cuando la decisión es `ajusta`. */
  motivo: z.string().nullable(),
  comentario: z.string().nullable(),
  plan: z.array(PlanItem),
  revisadoEn: IsoDateTime,
});
export type HumanReview = z.infer<typeof HumanReview>;

/** Referencia corta a una persona (quién validó, a quién se revisa). */
export const PersonRef = z.object({ id: Id, nombre: z.string().min(1) });
export type PersonRef = z.infer<typeof PersonRef>;

export const Certificate = z.object({
  id: Id,
  userId: Id,
  routeId: Id,
  emitidoEn: IsoDateTime,
  pdfUrl: z.url().nullable(),
  /** Mentora que validó las prácticas (sin validación humana no hay certificado). */
  validadoPor: Id,
  /** Aditivo (frente API): código verificable en `GET /certificates/:code/verificar`. */
  codigo: z.string().min(1).optional(),
  /** Aditivo (frente API): quién validó cada unidad lograda. */
  unidades: z
    .array(z.object({ unitId: Id, titulo: z.string(), attemptId: Id, validadoPor: PersonRef, validadoEn: IsoDateTime }))
    .optional(),
  /** Aditivo (programa): vigencia anual; al vencer se renueva con repasos y una práctica validada. */
  venceEn: IsoDateTime.optional(),
  vigente: z.boolean().optional(),
});
export type Certificate = z.infer<typeof Certificate>;

export const EventRecord = z.object({
  userId: Id,
  tipo: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  creadoEn: IsoDateTime,
});
export type EventRecord = z.infer<typeof EventRecord>;

