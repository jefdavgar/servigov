import { z } from 'zod';
import { Channel, Id, IsoDateTime, Mode } from './common';
import { PersonRef } from './entities';
import { Score } from './evaluation';

/*
 * Programa «Cuidadores de la Confianza» (Secretaría General, ajustes del 12-dic, docs/specs.md §Programa).
 * Gamificación, ruta por 3 habilidades, apoyo en vivo en el puesto, reportes «me pasó esto»,
 * actividades propias por entidad y tablero del programa. Reglas que no cambian:
 * - La IA propone y una persona valida: XP, racha y niveles miden práctica, nunca son la nota.
 *   La nota que cuenta y el certificado siguen saliendo solo de la validación de la mentora.
 * - El apoyo en vivo es primer auxilio emocional: no da XP y no guarda lo que pasó.
 * - Actividades y casos que propone la IA nacen en borrador y los aprueba una persona distinta al autor.
 */

// ---------- habilidades y niveles ----------
export const Skill = z.enum(['tecnica', 'socioemocional', 'estrategica']);
export type Skill = z.infer<typeof Skill>;
export const SKILLS = Skill.options;
export const SKILL_LABEL: Record<Skill, string> = {
  tecnica: 'Técnicas',
  socioemocional: 'Socioemocionales',
  estrategica: 'Estratégicas',
};

/** Nivel dentro de una habilidad: 1 Básico, 2 Intermedio, 3 Avanzado. */
export const SkillLevel = z.number().int().min(1).max(3);
export type SkillLevel = z.infer<typeof SkillLevel>;
export const SKILL_LEVEL_LABEL = { 1: 'Básico', 2: 'Intermedio', 3: 'Avanzado' } as const;

/** % de dominio del nivel actual a partir del cual se sube de nivel y lo dominado deja de repetirse. */
export const DOMINIO_UMBRAL = 80;

export const SkillProgress = z.object({
  habilidad: Skill,
  nivel: SkillLevel,
  /** 0-100: unidades logradas del nivel actual / unidades del nivel. */
  dominio: Score,
  unidadesNivel: z.number().int().min(0),
  unidadesLogradas: z.number().int().min(0),
  /** Ya está en el último nivel y lo domina. */
  completa: z.boolean(),
});
export type SkillProgress = z.infer<typeof SkillProgress>;

// ---------- gamificación ----------
/** Puntos por actividad. El apoyo en vivo no da XP (no se gamifica un mal momento). */
export const XP_REGLAS = {
  leccion_completada: 10,
  quiz_perfecto: 5,
  practica_enviada: 20,
  practica_validada: 30,
  repaso_completado: 10,
  actividad_asistida: 15,
  /** Como máximo una vez al día. */
  reporte_enviado: 5,
} as const;
export const XpMotivo = z.enum(Object.keys(XP_REGLAS) as [keyof typeof XP_REGLAS, ...(keyof typeof XP_REGLAS)[]]);
export type XpMotivo = z.infer<typeof XpMotivo>;

/** XP mínima de cada nivel general (índice 0 = nivel 1). */
export const XP_NIVELES = [0, 100, 250, 450, 700, 1000] as const;

export const GeneralLevel = z.object({
  nivel: z.number().int().min(1),
  xpNivel: z.number().int().min(0),
  /** null en el último nivel. */
  xpSiguiente: z.number().int().min(0).nullable(),
});
export type GeneralLevel = z.infer<typeof GeneralLevel>;

/**
 * Racha de práctica: días hábiles seguidos (lunes a sábado) con al menos una lección, práctica
 * o repaso. Domingos y festivos no la rompen.
 */
export const Streak = z.object({
  dias: z.number().int().min(0),
  mejor: z.number().int().min(0),
  hoyHecho: z.boolean(),
  ultimaActividad: IsoDateTime.nullable(),
});
export type Streak = z.infer<typeof Streak>;

/** Insignia digital (equivale al PIN). Sale con el certificado validado por una persona y vence con él. */
export const BADGE_NOMBRE = 'Cuidador de la Confianza';
export const Badge = z.object({
  nombre: z.literal(BADGE_NOMBRE),
  certificateId: Id,
  codigo: z.string().min(1),
  emitidaEn: IsoDateTime,
  venceEn: IsoDateTime,
  vigente: z.boolean(),
});
export type Badge = z.infer<typeof Badge>;

/** Vigencia del certificado y de la insignia. */
export const VIGENCIA_CERTIFICADO_MESES = 12;

// ---------- repasos y recordatorios ----------
/** Días hábiles tras lograr una unidad en que toca repasarla. */
export const REPASO_DIAS = [3, 10, 30] as const;

export const ReviewQuestion = z.object({
  id: Id,
  enunciado: z.string().min(1),
  opciones: z.array(z.string().min(1)).min(2).max(5),
});
export type ReviewQuestion = z.infer<typeof ReviewQuestion>;

export const Repaso = z.object({
  id: Id,
  unitId: Id,
  titulo: z.string().min(1),
  habilidad: Skill,
  venceEn: IsoDateTime,
  /** Sesiones cortas: nunca más de 3 minutos. */
  duracionMin: z.number().int().min(1).max(3),
  preguntas: z.array(ReviewQuestion).min(1).max(5),
});
export type Repaso = z.infer<typeof Repaso>;

export const RepasoAnswerRequest = z.object({
  respuestas: z.array(z.object({ preguntaId: Id, opcion: z.number().int().min(0) })).min(1),
});
export type RepasoAnswerRequest = z.infer<typeof RepasoAnswerRequest>;
export const RepasoAnswerResponse = z.object({
  aciertos: z.number().int().min(0),
  total: z.number().int().min(1),
  correctas: z.array(z.object({ preguntaId: Id, opcion: z.number().int().min(0) })),
  xpGanada: z.number().int().min(0),
  racha: Streak,
});
export type RepasoAnswerResponse = z.infer<typeof RepasoAnswerResponse>;

/** Hora de trabajo «HH:MM». Los recordatorios solo salen en el horario de atención 7:00–16:30. */
export const HORARIO_INICIO = '07:00';
export const HORARIO_FIN = '16:30';
export const WorkTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:MM')
  .refine((h) => h >= HORARIO_INICIO && h <= HORARIO_FIN, 'Entre 07:00 y 16:30');

export const ReminderPrefs = z.object({
  activo: z.boolean(),
  hora: WorkTime,
  canal: z.enum(['app', 'correo']),
  /** 1 = lunes … 6 = sábado. */
  dias: z.array(z.number().int().min(1).max(6)).min(1),
});
export type ReminderPrefs = z.infer<typeof ReminderPrefs>;

export const MyProgressResponse = z.object({
  xp: z.number().int().min(0),
  nivelGeneral: GeneralLevel,
  racha: Streak,
  habilidades: z.array(SkillProgress).length(3),
  insignia: Badge.nullable(),
  repasosHoy: z.array(Repaso),
  recordatorio: ReminderPrefs,
  xpReciente: z.array(z.object({ motivo: XpMotivo, xp: z.number().int(), en: IsoDateTime })).max(10),
});
export type MyProgressResponse = z.infer<typeof MyProgressResponse>;

// ---------- sesiones (uso y satisfacción) ----------
export const SessionKind = z.enum(['leccion', 'clase', 'practica', 'repaso', 'diagnostico', 'apoyo']);
export type SessionKind = z.infer<typeof SessionKind>;
export const Device = z.enum(['movil', 'pc']);
export type Device = z.infer<typeof Device>;

/** El cliente crea el `sesionId` al abrir una actividad. */
export const SessionStartRequest = z.object({ sesionId: Id, tipo: SessionKind, dispositivo: Device, refId: Id.optional() });
export type SessionStartRequest = z.infer<typeof SessionStartRequest>;
/** Calificación opcional al cerrar (1 a 5 caritas). */
export const SessionRateRequest = z.object({ puntaje: z.number().int().min(1).max(5) });
export type SessionRateRequest = z.infer<typeof SessionRateRequest>;
export const OkResponse = z.object({ ok: z.literal(true) });
export type OkResponse = z.infer<typeof OkResponse>;

// ---------- apoyo en vivo en el puesto ----------
export const RegulationExerciseId = z.enum(['respiracion', 'anclaje', 'agua_fria']);
export type RegulationExerciseId = z.infer<typeof RegulationExerciseId>;

/** Contenido estático: carga rápido, sin IA, y funciona aunque falle la red tras la primera visita. */
export const ApoyoContentResponse = z.object({
  aviso: z.string().min(1),
  ejercicios: z.array(
    z.object({
      id: RegulationExerciseId,
      titulo: z.string().min(1),
      duracionSeg: z.number().int().min(15).max(120),
      pasos: z.array(z.string().min(1)).min(1),
    }),
  ),
  desescalar: z.array(z.object({ titulo: z.string().min(1), texto: z.string().min(1), frases: z.array(z.string()) })).min(3),
  /** Cuándo parar y pedir apoyo (coordinador del punto, seguridad, línea de emergencias). */
  pedirAyuda: z.array(z.string().min(1)).min(1),
  fuente: z.string().min(1),
});
export type ApoyoContentResponse = z.infer<typeof ApoyoContentResponse>;

/** Solo métricas de uso: nunca qué pasó ni quién era el ciudadano. */
export const ApoyoUsoRequest = z.object({
  ejercicio: RegulationExerciseId.nullable(),
  completado: z.boolean(),
  /** ¿Te sirvió? 1 no, 2 algo, 3 sí. */
  ayudo: z.number().int().min(1).max(3).nullable(),
});
export type ApoyoUsoRequest = z.infer<typeof ApoyoUsoRequest>;

// ---------- reportes «me pasó esto» ----------
export const ReportCategory = z.enum([
  'fuera_de_protocolo',
  'ciudadano_agresivo',
  'tramite_confuso',
  'falla_de_sistema',
  'accesibilidad',
  'otro',
]);
export type ReportCategory = z.infer<typeof ReportCategory>;
export const ReportState = z.enum(['nuevo', 'en_revision', 'convertido_en_caso', 'respondido', 'descartado']);
export type ReportState = z.infer<typeof ReportState>;

export const ReportCreateRequest = z.object({
  texto: z.string().trim().min(10).max(2000),
  modo: Mode.default('chat'),
  canal: Channel.optional(),
  puntoId: Id.optional(),
  /** Por defecto el equipo de contenido no ve el nombre. */
  mostrarNombre: z.boolean().default(false),
});
export type ReportCreateRequest = z.input<typeof ReportCreateRequest>;

/** Lo que propone la IA al recibir el reporte; el equipo de contenido decide. */
export const ReportTriage = z.object({
  categoria: ReportCategory,
  habilidad: Skill,
  resumen: z.string().min(1).max(300),
  /** Se podría convertir en caso de práctica. */
  posibleCaso: z.boolean(),
  /** Amenaza o riesgo para alguien: va primero en la bandeja. */
  riesgo: z.boolean(),
});
export type ReportTriage = z.infer<typeof ReportTriage>;

export const Report = z.object({
  id: Id,
  entityId: Id,
  /** null cuando la persona no quiso mostrar su nombre. */
  autor: PersonRef.nullable(),
  /** Texto sin datos personales del ciudadano (cédulas, teléfonos, correos y nombres se tapan). */
  texto: z.string().min(1),
  canal: Channel.nullable(),
  puntoId: Id.nullable(),
  sugerenciaIa: ReportTriage.nullable(),
  estado: ReportState,
  respuesta: z.string().nullable(),
  atendidoPor: PersonRef.nullable(),
  /** Caso en borrador creado desde este reporte. */
  caseId: Id.nullable(),
  creadoEn: IsoDateTime,
});
export type Report = z.infer<typeof Report>;

export const ReportResponse = z.object({ reporte: Report });
export type ReportResponse = z.infer<typeof ReportResponse>;
export const ReportsResponse = z.object({ reportes: z.array(Report) });
export type ReportsResponse = z.infer<typeof ReportsResponse>;
export const ReportsQuery = z.object({ estado: ReportState.optional() });
export type ReportsQuery = z.input<typeof ReportsQuery>;
export const ReportUpdateRequest = z.object({
  estado: z.enum(['en_revision', 'respondido', 'descartado']),
  respuesta: z.string().trim().max(1000).optional(),
});
export type ReportUpdateRequest = z.infer<typeof ReportUpdateRequest>;

// ---------- actividades propias por entidad ----------
export const ActivityState = z.enum(['borrador', 'en_revision', 'aprobada', 'rechazada']);
export type ActivityState = z.infer<typeof ActivityState>;

export const ActivityProposalRequest = z.object({
  /** Idea en palabras del enlace, p. ej. «lunes al parque con gestores». */
  idea: z.string().trim().min(5).max(500),
  habilidad: Skill.optional(),
  fecha: IsoDateTime.optional(),
  lugar: z.string().trim().max(200).optional(),
  duracionMin: z.number().int().min(10).max(240).optional(),
});
export type ActivityProposalRequest = z.infer<typeof ActivityProposalRequest>;

/** Campos que propone la IA y que el enlace puede editar antes de enviar a revisión. */
export const ActivityFields = z.object({
  titulo: z.string().trim().min(1).max(120),
  objetivo: z.string().trim().min(1).max(400),
  habilidad: Skill,
  duracionMin: z.number().int().min(10).max(240),
  fecha: IsoDateTime.nullable(),
  lugar: z.string().trim().max(200).nullable(),
  pasos: z.array(z.string().trim().min(1)).min(1).max(10),
  materiales: z.array(z.string().trim().min(1)).max(10),
  comoSeMide: z.string().trim().min(1).max(300),
});
export type ActivityFields = z.infer<typeof ActivityFields>;

export const Activity = ActivityFields.extend({
  id: Id,
  entityId: Id,
  autor: PersonRef,
  idea: z.string(),
  estado: ActivityState,
  /** La IA armó el borrador (siempre lo revisa una persona). */
  propuestaIa: z.boolean(),
  revisadaPor: PersonRef.nullable(),
  motivoRechazo: z.string().nullable(),
  asistentes: z.number().int().min(0),
  creadoEn: IsoDateTime,
});
export type Activity = z.infer<typeof Activity>;

export const ActivityResponse = z.object({ actividad: Activity });
export type ActivityResponse = z.infer<typeof ActivityResponse>;
export const ActivitiesResponse = z.object({ actividades: z.array(Activity) });
export type ActivitiesResponse = z.infer<typeof ActivitiesResponse>;
export const ActivityUpdateRequest = ActivityFields.partial();
export type ActivityUpdateRequest = z.infer<typeof ActivityUpdateRequest>;
/** Aprueba una persona con rol contenido o admin, distinta al autor. */
export const ActivityReviewRequest = z
  .object({ decision: z.enum(['aprueba', 'rechaza']), motivo: z.string().trim().max(500).optional() })
  .refine((r) => r.decision === 'aprueba' || (r.motivo ?? '').length > 0, { message: 'Rechazar exige motivo', path: ['motivo'] });
export type ActivityReviewRequest = z.infer<typeof ActivityReviewRequest>;

// ---------- puntos de atención y trámites ----------
export const PuntoAtencion = z.object({
  id: Id,
  nombre: z.string().min(1),
  tipo: z.enum(['supercade', 'cade', 'otro']),
  localidad: z.string().nullable(),
});
export type PuntoAtencion = z.infer<typeof PuntoAtencion>;
export const PuntosResponse = z.object({ puntos: z.array(PuntoAtencion) });
export type PuntosResponse = z.infer<typeof PuntosResponse>;

/** Los trámites viven en bogota.gov.co; Croma solo complementa. */
export const TramiteLink = z.object({
  nombre: z.string().min(1),
  url: z.url(),
  fuente: z.enum(['bogota.gov.co', 'croma']),
});
export type TramiteLink = z.infer<typeof TramiteLink>;

// ---------- tablero del programa ----------
/** Meta anual del programa: 10 % de los servidores de cada entidad graduados (certificado vigente). */
export const META_ANUAL_GRADUADOS = 0.1;

export const ProgramDashboardQuery = z.object({ anio: z.coerce.number().int().min(2025).max(2100).optional() });
export type ProgramDashboardQuery = z.input<typeof ProgramDashboardQuery>;

const pct = z.number().min(0).max(100).nullable();
export const EntityProgramRow = z.object({
  entityId: Id,
  nombre: z.string(),
  servidores: z.number().int().min(0),
  /** Activaron su cuenta / registrados. */
  accesoPct: pct,
  /** Con al menos una sesión en los últimos 30 días / con acceso. */
  usoPct: pct,
  /** Activos que volvieron en 2 o más semanas distintas en los últimos 30 días / activos. */
  recurrenciaPct: pct,
  sesionesPorSemana: z.number().min(0).nullable(),
  /** Promedio 1-5 de la calificación por sesión. */
  satisfaccion: z.number().min(1).max(5).nullable(),
  graduadosVigentes: z.number().int().min(0),
  meta: z.number().int().min(0),
  /** graduadosVigentes / meta, tope 100. */
  avanceMetaPct: pct,
  estado: z.enum(['en_meta', 'en_camino', 'rezagada']),
});
export type EntityProgramRow = z.infer<typeof EntityProgramRow>;

export const ProgramDashboardResponse = z.object({
  fuente: z.enum(['memoria', 'clickhouse']),
  anio: z.number().int(),
  corte: IsoDateTime,
  metaAnual: z.literal(META_ANUAL_GRADUADOS),
  totales: EntityProgramRow.omit({ entityId: true, nombre: true, estado: true }).extend({
    entidades: z.number().int().min(0),
    puntos: z.number().int().min(0),
  }),
  entidades: z.array(EntityProgramRow),
  habilidades: z.array(z.object({ habilidad: Skill, dominioPromedio: pct, porNivel: z.tuple([z.number().int(), z.number().int(), z.number().int()]) })),
  apoyoEnVivo: z.object({ usos: z.number().int().min(0), ayudoPct: pct }),
  reportes: z.object({ nuevos: z.number().int().min(0), convertidosEnCaso: z.number().int().min(0), conRiesgo: z.number().int().min(0) }),
  /** Los datos son de ejemplo (demo) y no de personas reales. */
  datosDeEjemplo: z.boolean(),
});
export type ProgramDashboardResponse = z.infer<typeof ProgramDashboardResponse>;
