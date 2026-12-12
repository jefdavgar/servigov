import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import type {
  AiEvaluation,
  AiFlag,
  Channel,
  ChatMessage,
  CriterionAdjustment,
  CriterionId,
  EnrollmentState,
  LessonType,
  Mode,
  PlanItem,
  ReviewDecision,
  Role,
  AttemptState,
} from '@servigov/contracts';

/*
 * Esquema de specs §5. Columnas en snake_case; los campos TS en camelCase como en
 * `@servigov/contracts`. Los enums se guardan como texto (los valida zod en la API),
 * así agregar un valor no exige migrar un tipo de Postgres.
 */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const creadoEn = () => ts('creado_en').notNull().defaultNow();

export const entities = pgTable('entities', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  codigoSigep: text('codigo_sigep'),
  creadoEn: creadoEn(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityId: uuid('entity_id')
      .notNull()
      .references(() => entities.id),
    /** Siempre en minúsculas. */
    email: text('email').notNull(),
    nombre: text('nombre').notNull(),
    rol: text('rol').$type<Role>().notNull(),
    canal: text('canal').$type<Channel>().notNull(),
    mentorId: uuid('mentor_id').references((): AnyPgColumn => users.id),
    /** null hasta el primer ingreso (primeraVez). */
    ultimoIngresoEn: ts('ultimo_ingreso_en'),
    /** Última invitación enviada (vence a los 7 días si no entra). */
    invitadoEn: ts('invitado_en').notNull().defaultNow(),
    /** Activación de la cuenta (M03/D02): confirmó nombre y canal y autorizó el tratamiento de datos. */
    datosAutorizadosEn: ts('datos_autorizados_en'),
    creadoEn: creadoEn(),
  },
  (t) => [uniqueIndex('users_email_uq').on(t.email), index('users_entity_idx').on(t.entityId)],
);

export const loginCodes = pgTable(
  'login_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** HMAC-SHA256 del código; el código en claro nunca se guarda. */
    codigoHash: text('codigo_hash').notNull(),
    venceEn: ts('vence_en').notNull(),
    usadoEn: ts('usado_en'),
    /** Intentos fallidos; al llegar al límite el código queda inservible. */
    intentos: integer('intentos').notNull().default(0),
    creadoEn: creadoEn(),
  },
  (t) => [index('login_codes_user_idx').on(t.userId, t.creadoEn)],
);

export const routes = pgTable('routes', {
  id: uuid('id').primaryKey().defaultRandom(),
  entityId: uuid('entity_id')
    .notNull()
    .references(() => entities.id),
  nombre: text('nombre').notNull(),
  canal: text('canal').$type<Channel>().notNull(),
  diagnosticoActivo: boolean('diagnostico_activo').notNull().default(true),
  umbral: integer('umbral').notNull().default(70),
});

export const units = pgTable('units', {
  id: uuid('id').primaryKey().defaultRandom(),
  titulo: text('titulo').notNull(),
  criterioPrincipal: text('criterio_principal').$type<CriterionId>().notNull(),
  orden: integer('orden').notNull().default(0),
});

export const routeUnits = pgTable(
  'route_units',
  {
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id, { onDelete: 'cascade' }),
    unitId: uuid('unit_id')
      .notNull()
      .references(() => units.id),
    orden: integer('orden').notNull(),
    obligatoria: boolean('obligatoria').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.routeId, t.unitId] })],
);

export const lessons = pgTable(
  'lessons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    unitId: uuid('unit_id')
      .notNull()
      .references(() => units.id),
    tipo: text('tipo').$type<LessonType>().notNull(),
    titulo: text('titulo').notNull(),
    orden: integer('orden').notNull().default(0),
    contenido: jsonb('contenido_json').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index('lessons_unit_idx').on(t.unitId, t.orden)],
);

export const cases = pgTable(
  'cases',
  {
    /** Texto: el id del caso en `content/casos` (p. ej. `caso-prac-01`), que también usa `packages/ai`. */
    id: text('id').primaryKey(),
    unitId: uuid('unit_id')
      .notNull()
      .references(() => units.id),
    titulo: text('titulo').notNull(),
    personaSimulada: text('persona_simulada').notNull(),
    situacion: text('situacion').notNull(),
    objetivo: text('objetivo').notNull(),
    vozId: text('voz_id'),
    /**
     * `borrador` = propuesto desde una ficha SUIT, aún sin persona que lo valide: nunca aparece
     * en la práctica. Los casos de `content/casos` entran `aprobado`.
     */
    estado: text('estado').$type<'borrador' | 'aprobado'>().notNull().default('aprobado'),
    /** Borrador completo de `generarCasoDesdeFicha` (datos correctos, guion, fuente, advertencias). */
    borrador: jsonb('borrador_json').$type<Record<string, unknown>>(),
    creadoPor: uuid('creado_por').references((): AnyPgColumn => users.id),
    aprobadoPor: uuid('aprobado_por').references((): AnyPgColumn => users.id),
    aprobadoEn: ts('aprobado_en'),
  },
  (t) => [index('cases_unit_idx').on(t.unitId)],
);

export const enrollments = pgTable(
  'enrollments',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id),
    unidadesSaltadas: jsonb('unidades_saltadas').$type<string[]>().notNull().default([]),
    estado: text('estado').$type<EnrollmentState>().notNull().default('activa'),
    creadoEn: creadoEn(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.routeId] })],
);

/** Banderas del intento puestas por el sistema (p. ej. `evaluacion_invalida`, `intento_manipulacion`). */
export type AttemptSystemFlag = AiFlag;

export const attempts = pgTable(
  'attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id').references(() => lessons.id),
    caseId: text('case_id').references(() => cases.id),
    modo: text('modo').$type<Mode>().notNull(),
    transcripcion: jsonb('transcripcion').$type<ChatMessage[]>().notNull().default([]),
    audioUrl: text('audio_url'),
    estado: text('estado').$type<AttemptState>().notNull().default('en_curso'),
    banderas: jsonb('banderas').$type<AttemptSystemFlag[]>().notNull().default([]),
    creadoEn: creadoEn(),
    actualizadoEn: ts('actualizado_en').notNull().defaultNow(),
  },
  (t) => [
    index('attempts_user_idx').on(t.userId, t.creadoEn),
    index('attempts_estado_idx').on(t.estado),
    check('attempts_leccion_o_caso', sql`(${t.lessonId} is null) <> (${t.caseId} is null)`),
  ],
);

export const aiEvaluations = pgTable('ai_evaluations', {
  attemptId: uuid('attempt_id')
    .primaryKey()
    .references(() => attempts.id, { onDelete: 'cascade' }),
  /** JSON completo del evaluador, ya validado (criterios con puntaje y evidencia, momentos). */
  evaluacion: jsonb('evaluacion_json').$type<AiEvaluation>().notNull(),
  total: integer('total').notNull(),
  confianza: real('confianza').notNull(),
  banderas: jsonb('banderas').$type<string[]>().notNull().default([]),
  modelo: text('modelo').notNull(),
  versionRubrica: text('version_rubrica').notNull(),
  creadoEn: creadoEn(),
});

export const humanReviews = pgTable('human_reviews', {
  attemptId: uuid('attempt_id')
    .primaryKey()
    .references(() => attempts.id, { onDelete: 'cascade' }),
  mentorId: uuid('mentor_id')
    .notNull()
    .references(() => users.id),
  decision: text('decision').$type<ReviewDecision>().notNull(),
  /** Nota IA y nota mentora por criterio. */
  puntajesFinales: jsonb('puntajes_finales_json').$type<CriterionAdjustment[]>().notNull(),
  totalFinal: integer('total_final').notNull(),
  motivo: text('motivo'),
  comentario: text('comentario'),
  plan: jsonb('plan_json').$type<PlanItem[]>().notNull().default([]),
  revisadoEn: ts('revisado_en').notNull().defaultNow(),
});

export const certificates = pgTable(
  'certificates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id),
    emitidoEn: ts('emitido_en').notNull().defaultNow(),
    pdfUrl: text('pdf_url'),
    validadoPor: uuid('validado_por')
      .notNull()
      .references(() => users.id),
    /** Código público verificable (`SG-XXXX-XXXX`). */
    codigo: text('codigo'),
    /** Quién validó cada unidad lograda: `{ unitId, attemptId, mentorId, validadoEn }`. */
    unidades: jsonb('unidades_json').$type<CertificateUnitRecord[]>().notNull().default([]),
  },
  (t) => [uniqueIndex('certificates_codigo_uq').on(t.codigo), uniqueIndex('certificates_user_route_uq').on(t.userId, t.routeId)],
);

export interface CertificateUnitRecord {
  unitId: string;
  attemptId: string;
  mentorId: string;
  validadoEn: string;
}

/** Avance de una persona en una lección que no es práctica (video, clase, quiz). */
export const lessonProgress = pgTable(
  'lesson_progress',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id),
    transcripcion: jsonb('transcripcion').$type<ChatMessage[]>().notNull().default([]),
    /** preguntaId → alguna vez respondida bien. */
    respuestas: jsonb('respuestas').$type<Record<string, boolean>>().notNull().default({}),
    completadaEn: ts('completada_en'),
    creadoEn: creadoEn(),
    actualizadoEn: ts('actualizado_en').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
);

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tipo: text('tipo').notNull(),
    payload: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    creadoEn: creadoEn(),
  },
  (t) => [index('events_user_tipo_idx').on(t.userId, t.tipo)],
);

/** Sugerencia de ruta guardada (Jev, track B) y su confirmación humana. */
export interface StoredRouteSuggestion {
  sugeridas: string[];
  saltables: string[];
  paraPersona: string[];
}

/**
 * Diagnóstico de 3 casos (specs §3). Una transcripción por caso. Nunca guarda una nota:
 * solo fortalezas, focos y la ruta sugerida, que se aplica de inmediato y queda pendiente
 * de que la mentora (o el admin) la confirme o la ajuste.
 */
export const diagnostics = pgTable(
  'diagnostics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routeId: uuid('route_id')
      .notNull()
      .references(() => routes.id),
    modo: text('modo').$type<Mode>().notNull(),
    /** Ids de `content/casos` (tipo diagnóstico), en orden. */
    casos: jsonb('casos').$type<string[]>().notNull(),
    casoActual: integer('caso_actual').notNull().default(0),
    transcripciones: jsonb('transcripciones').$type<ChatMessage[][]>().notNull(),
    estado: text('estado').$type<'en_curso' | 'terminado'>().notNull().default('en_curso'),
    fortalezas: jsonb('fortalezas').$type<string[]>().notNull().default([]),
    focos: jsonb('focos').$type<string[]>().notNull().default([]),
    sugerencia: jsonb('sugerencia_json').$type<StoredRouteSuggestion>(),
    rutaEstado: text('ruta_estado').$type<'pendiente' | 'confirmada' | 'ajustada'>(),
    rutaRevisadaPor: uuid('ruta_revisada_por').references(() => users.id),
    rutaRevisadaEn: ts('ruta_revisada_en'),
    creadoEn: creadoEn(),
    terminadoEn: ts('terminado_en'),
  },
  (t) => [index('diagnostics_user_idx').on(t.userId, t.creadoEn)],
);
