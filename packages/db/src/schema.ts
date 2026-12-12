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
  ActivityFields,
  ActivityState,
  Device,
  ReportState,
  ReportTriage,
  SessionKind,
  Skill,
  XpMotivo,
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
    /** Programa: punto de la red CADE donde atiende. */
    puntoId: uuid('punto_id').references((): AnyPgColumn => puntos.id),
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
  /** Programa: habilidad y nivel (1 Básico, 2 Intermedio, 3 Avanzado). */
  habilidad: text('habilidad').$type<Skill>().notNull().default('tecnica'),
  nivel: integer('nivel').notNull().default(1),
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
    /** Programa: ficha del trámite en bogota.gov.co (Croma solo complementa). */
    tramite: jsonb('tramite_json').$type<{ nombre: string; url: string; fuente: 'bogota.gov.co' | 'croma' }>(),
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
    /** Programa: vigencia anual (emitido + 12 meses). null en certificados anteriores = emitido + 12 meses. */
    venceEn: ts('vence_en'),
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

// ---------- programa «Cuidadores de la Confianza» (12-dic) ----------

/** Puntos de la red CADE (SuperCADE y CADE). */
export const puntos = pgTable('puntos', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  tipo: text('tipo').$type<'supercade' | 'cade' | 'otro'>().notNull(),
  localidad: text('localidad'),
});

/** Libro de XP: una fila por logro; el total es la suma. `refId` evita dar XP dos veces por lo mismo. */
export const xpLedger = pgTable(
  'xp_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    motivo: text('motivo').$type<XpMotivo>().notNull(),
    xp: integer('xp').notNull(),
    refId: text('ref_id').notNull(),
    creadoEn: creadoEn(),
  },
  (t) => [uniqueIndex('xp_ledger_uq').on(t.userId, t.motivo, t.refId), index('xp_ledger_user_idx').on(t.userId, t.creadoEn)],
);

/** Repasos espaciados (3, 10 y 30 días hábiles tras lograr una unidad). */
export const repasos = pgTable(
  'repasos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    unitId: uuid('unit_id')
      .notNull()
      .references(() => units.id),
    /** 1, 2 o 3 (posición en REPASO_DIAS). */
    ronda: integer('ronda').notNull(),
    venceEn: ts('vence_en').notNull(),
    hechoEn: ts('hecho_en'),
    aciertos: integer('aciertos'),
    total: integer('total'),
    recordadoEn: ts('recordado_en'),
  },
  (t) => [uniqueIndex('repasos_uq').on(t.userId, t.unitId, t.ronda), index('repasos_vence_idx').on(t.venceEn)],
);

export const reminderPrefs = pgTable('reminder_prefs', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  activo: boolean('activo').notNull().default(true),
  /** «HH:MM» entre 07:00 y 16:30 (hora de Bogotá). */
  hora: text('hora').notNull().default('07:30'),
  canal: text('canal').$type<'app' | 'correo'>().notNull().default('app'),
  /** 1 = lunes … 6 = sábado. */
  dias: jsonb('dias').$type<number[]>().notNull().default([1, 2, 3, 4, 5, 6]),
});

/** Sesiones cortas (uso, recurrencia y satisfacción). El id lo crea el cliente. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tipo: text('tipo').$type<SessionKind>().notNull(),
    dispositivo: text('dispositivo').$type<Device>().notNull(),
    refId: text('ref_id'),
    iniciadaEn: ts('iniciada_en').notNull().defaultNow(),
    /** Calificación 1-5 al cerrar (opcional). */
    puntaje: integer('puntaje'),
  },
  (t) => [index('sessions_user_idx').on(t.userId, t.iniciadaEn)],
);

/** «Me pasó esto». Solo se guarda el texto ya sin datos personales del ciudadano. */
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityId: uuid('entity_id')
      .notNull()
      .references(() => entities.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    mostrarNombre: boolean('mostrar_nombre').notNull().default(false),
    textoRedactado: text('texto_redactado').notNull(),
    modo: text('modo').$type<Mode>().notNull().default('chat'),
    canal: text('canal').$type<Channel>(),
    puntoId: uuid('punto_id').references(() => puntos.id),
    triage: jsonb('triage_json').$type<ReportTriage>(),
    estado: text('estado').$type<ReportState>().notNull().default('nuevo'),
    respuesta: text('respuesta'),
    atendidoPor: uuid('atendido_por').references(() => users.id),
    caseId: text('case_id').references(() => cases.id),
    creadoEn: creadoEn(),
  },
  (t) => [index('reports_estado_idx').on(t.estado, t.creadoEn), index('reports_user_idx').on(t.userId)],
);

/** Actividades propias de una entidad: la IA arma el borrador y las aprueba una persona distinta al autor. */
export const activities = pgTable(
  'activities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entityId: uuid('entity_id')
      .notNull()
      .references(() => entities.id),
    autorId: uuid('autor_id')
      .notNull()
      .references(() => users.id),
    idea: text('idea').notNull(),
    campos: jsonb('campos_json').$type<ActivityFields>().notNull(),
    estado: text('estado').$type<ActivityState>().notNull().default('borrador'),
    propuestaIa: boolean('propuesta_ia').notNull().default(true),
    revisadaPor: uuid('revisada_por').references(() => users.id),
    revisadaEn: ts('revisada_en'),
    motivoRechazo: text('motivo_rechazo'),
    creadoEn: creadoEn(),
  },
  (t) => [index('activities_entity_idx').on(t.entityId, t.estado)],
);

export const activityAttendance = pgTable(
  'activity_attendance',
  {
    activityId: uuid('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    creadoEn: creadoEn(),
  },
  (t) => [primaryKey({ columns: [t.activityId, t.userId] })],
);

/**
 * Sesiones de formación agendadas (3 por persona, 1,5 h). Fecha y hora van como texto de Bogotá
 * («2026-12-15», «08:30»): es lo que se muestra y lo que ordena. Solo las `agendada` ocupan
 * cupo, número y día; las canceladas quedan de historial. `externo_id` = id del evento en el
 * sistema de agendamiento externo, si hay uno conectado (docs/agendamiento.md).
 */
export const agendaSesiones = pgTable(
  'agenda_sesiones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entityId: uuid('entity_id')
      .notNull()
      .references(() => entities.id),
    numero: integer('numero').notNull(),
    fecha: text('fecha').notNull(),
    hora: text('hora').notNull(),
    estado: text('estado').$type<'agendada' | 'cancelada'>().notNull().default('agendada'),
    externoId: text('externo_id'),
    creadoEn: creadoEn(),
  },
  (t) => [
    uniqueIndex('agenda_user_numero_uq').on(t.userId, t.numero).where(sql`${t.estado} = 'agendada'`),
    uniqueIndex('agenda_user_fecha_uq').on(t.userId, t.fecha).where(sql`${t.estado} = 'agendada'`),
    index('agenda_slot_idx').on(t.fecha, t.hora),
    index('agenda_entity_idx').on(t.entityId, t.fecha),
    check('agenda_numero_ck', sql`${t.numero} between 1 and 3`),
  ],
);
