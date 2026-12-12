import { z } from 'zod';
import { AttemptState, ReviewDecision } from './attempt';
import { ChatMessage, TurnInput } from './chat';
import { Channel, Id, IsoDateTime, LoginCodeValue, Mode, Role, WorkEmail } from './common';
import {
  Attempt,
  Case,
  Certificate,
  HumanReview,
  Lesson,
  PersonRef,
  PlanItem,
  Route,
  RouteUnit,
  Unit,
  User,
} from './entities';
import { AiEvaluation, AiFlag, CriterionId, Score } from './evaluation';

/*
 * Request/response de cada endpoint de specs §6, todos bajo `/api`.
 * Convención: `XRequest` es lo que envía el cliente (tipo de entrada de zod, con
 * opcionales y valores por defecto); `XResponse` es lo que devuelve la API.
 * La sesión viaja en una cookie httpOnly que pone `POST /auth/verify`.
 */

// ---------- salud ----------
export const HealthResponse = z.object({ ok: z.literal(true), version: z.string() });
export type HealthResponse = z.infer<typeof HealthResponse>;

// ---------- auth ----------
export const AuthCodeRequest = z.object({ email: WorkEmail });
export type AuthCodeRequest = z.input<typeof AuthCodeRequest>;
/** Responde igual exista o no el correo (no revela quién tiene cuenta). */
export const AuthCodeResponse = z.object({ enviado: z.literal(true), venceEn: IsoDateTime });
export type AuthCodeResponse = z.infer<typeof AuthCodeResponse>;

export const AuthVerifyRequest = z.object({ email: WorkEmail, codigo: LoginCodeValue });
export type AuthVerifyRequest = z.input<typeof AuthVerifyRequest>;
export const AuthVerifyResponse = z.object({
  usuario: User,
  /** Primera entrada: el front lleva a `/bienvenida` (diagnóstico). */
  primeraVez: z.boolean(),
  /** Aditivo (frente API): false = falta activar la cuenta (nombre, canal y autorización de datos, M03/D02). */
  cuentaActivada: z.boolean().optional(),
});
export type AuthVerifyResponse = z.infer<typeof AuthVerifyResponse>;

/** Sesión actual (para que el front sepa quién entró sin leer la cookie httpOnly). */
export const AuthMeResponse = z.object({
  usuario: User,
  /** Aditivo (frente API): false = falta activar la cuenta (M03/D02). */
  cuentaActivada: z.boolean().optional(),
});
export type AuthMeResponse = z.infer<typeof AuthMeResponse>;
/** Cierre de sesión: borra la cookie. */
export const AuthLogoutResponse = z.object({ ok: z.literal(true) });
export type AuthLogoutResponse = z.infer<typeof AuthLogoutResponse>;

// ---------- admin: servidores ----------
export const AdminCreateUserRequest = z.object({
  email: WorkEmail,
  nombre: z.string().trim().min(1),
  rol: Role.default('servidor'),
  canal: Channel,
  mentorId: Id.nullable().default(null),
});
export type AdminCreateUserRequest = z.input<typeof AdminCreateUserRequest>;
export const AdminCreateUserResponse = z.object({ usuario: User, invitacionEnviada: z.boolean() });
export type AdminCreateUserResponse = z.infer<typeof AdminCreateUserResponse>;

export const AdminListUsersQuery = z.object({
  rol: Role.optional(),
  q: z.string().optional(),
});
export type AdminListUsersQuery = z.input<typeof AdminListUsersQuery>;
/** Estado del acceso de un servidor invitado (tablero D12). */
export const AccessState = z.enum(['activo', 'por_activar', 'vencido']);
export type AccessState = z.infer<typeof AccessState>;

export const AdminUserRow = User.extend({
  /** Avance de la ruta 0-100 (solo prácticas validadas por una persona). */
  avance: Score,
  ultimaActividad: IsoDateTime.nullable(),
  mentora: PersonRef.nullable(),
  /**
   * Aditivo (frente web): activo = ya entró; por_activar = invitación vigente sin usar;
   * vencido = la invitación expiró. Si falta, el front lo deduce de `ultimaActividad`.
   */
  estadoAcceso: AccessState.optional(),
});
export type AdminUserRow = z.infer<typeof AdminUserRow>;
export const AdminListUsersResponse = z.object({ usuarios: z.array(AdminUserRow) });
export type AdminListUsersResponse = z.infer<typeof AdminListUsersResponse>;

// ---------- diagnóstico (3 casos, voz con alternativa por chat) ----------
export const DiagnosticStartRequest = z.object({ modo: Mode.default('voz') });
export type DiagnosticStartRequest = z.input<typeof DiagnosticStartRequest>;
export const DiagnosticStartResponse = z.object({
  diagnosticoId: Id,
  totalCasos: z.number().int().positive(),
  casoActual: z.number().int().positive(),
  mensajes: z.array(ChatMessage),
});
export type DiagnosticStartResponse = z.infer<typeof DiagnosticStartResponse>;

export const DiagnosticTurnRequest = TurnInput;
export type DiagnosticTurnRequest = z.input<typeof DiagnosticTurnRequest>;
export const DiagnosticTurnResponse = z.object({
  mensajes: z.array(ChatMessage),
  casoActual: z.number().int().positive(),
  /** Ya no quedan casos: el front llama a `finish`. */
  listo: z.boolean(),
});
export type DiagnosticTurnResponse = z.infer<typeof DiagnosticTurnResponse>;

// ---------- ruta ----------
export const UnitStatus = z.enum(['hecha', 'ahora', 'bloqueada', 'saltada']);
export type UnitStatus = z.infer<typeof UnitStatus>;
export const LessonStatus = z.enum(['hecha', 'ahora', 'bloqueada']);
export type LessonStatus = z.infer<typeof LessonStatus>;

export const RouteStep = z.object({
  tipo: z.enum(['leccion', 'practica', 'certificado']),
  id: Id,
  titulo: z.string(),
});
export type RouteStep = z.infer<typeof RouteStep>;

export const MyRouteResponse = z.object({
  ruta: Route,
  unidades: z.array(
    z.object({
      unidad: Unit,
      orden: z.number().int().min(0),
      obligatoria: z.boolean(),
      estado: UnitStatus,
      lecciones: z.array(
        z.object({ id: Id, titulo: z.string(), tipo: Lesson.shape.tipo, estado: LessonStatus }),
      ),
    }),
  ),
  /** 0-100; solo cuenta lo validado por una persona. */
  avance: Score,
  /** El único paso principal de la pantalla de ruta. */
  siguientePaso: RouteStep.nullable(),
  puedeCertificar: z.boolean(),
});
export type MyRouteResponse = z.infer<typeof MyRouteResponse>;

/**
 * Ruta sugerida por el diagnóstico (Jev, track B). Se aplica de inmediato (specs §3 regla 4)
 * y queda `pendiente` hasta que la mentora o el admin la confirma o la ajusta.
 */
export const DiagnosticRouteSuggestion = z.object({
  /** Unidades que conviene hacer (incluye siempre las obligatorias). */
  sugeridas: z.array(Id),
  /** Opcionales que se proponen saltar (son las que quedan saltadas al aplicar). */
  saltables: z.array(Id),
  /** Jev no estuvo seguro: no se saltan y decide una persona. */
  paraPersona: z.array(Id),
  estado: z.enum(['pendiente', 'confirmada', 'ajustada']),
  revisadaPor: PersonRef.nullable(),
  revisadaEn: IsoDateTime.nullable(),
});
export type DiagnosticRouteSuggestion = z.infer<typeof DiagnosticRouteSuggestion>;

/** El diagnóstico nunca se muestra como nota: solo fortalezas, focos y la ruta resultante. */
export const DiagnosticFinishResponse = z.object({
  ruta: MyRouteResponse,
  fortalezas: z.array(z.string()),
  focos: z.array(z.string()),
  unidadesSaltadas: z.array(Id),
  /** Aditivo (frente API): la sugerencia y su estado de confirmación humana. */
  sugerencia: DiagnosticRouteSuggestion.optional(),
});
export type DiagnosticFinishResponse = z.infer<typeof DiagnosticFinishResponse>;

// ---------- lecciones ----------
export const LessonResponse = z.object({
  /** Sin respuestas correctas del quiz ni de las pausas del video. */
  leccion: Lesson,
  /** Aditivo (frente API): avance de la persona en la lección (para retomar la clase con Sofía). */
  progreso: z.object({ completada: z.boolean(), mensajes: z.array(ChatMessage) }).optional(),
});
export type LessonResponse = z.infer<typeof LessonResponse>;

export const LessonAnswerRequest = z.object({
  /** Pregunta del quiz o de la pausa del video; vacío en la clase con Sofía. */
  preguntaId: Id.optional(),
  /** Opción elegida o texto libre (turno con Sofía). */
  respuesta: z.string().trim().min(1).max(4000),
  /** Canal del turno: con `voz` la API devuelve la respuesta hablada de Sofía (`audioUrl`). */
  modo: Mode.default('chat'),
});
export type LessonAnswerRequest = z.input<typeof LessonAnswerRequest>;
export const LessonAnswerResponse = z.object({
  /** null cuando no aplica (conversación libre con Sofía). */
  correcta: z.boolean().nullable(),
  mensajes: z.array(ChatMessage),
  completada: z.boolean(),
});
export type LessonAnswerResponse = z.infer<typeof LessonAnswerResponse>;

/**
 * Aditivo (voz en vivo): lo que dice Sofía al empezar la clase en vivo, para oírlo apenas la
 * persona toca «Empezar». Con `voz`, cada mensaje trae `audioUrl`. No guarda nada.
 */
export const LessonOpenRequest = z.object({ modo: Mode.default('voz') });
export type LessonOpenRequest = z.input<typeof LessonOpenRequest>;
export const LessonOpenResponse = z.object({ mensajes: z.array(ChatMessage) });
export type LessonOpenResponse = z.infer<typeof LessonOpenResponse>;

// ---------- práctica con ciudadano simulado ----------
export const PracticeStartRequest = z.object({ caseId: Id, modo: Mode.default('chat') });
export type PracticeStartRequest = z.input<typeof PracticeStartRequest>;
export const PracticeStartResponse = z.object({
  attempt: Attempt,
  caso: Case,
  /** Primer mensaje del ciudadano simulado (isAi: true). Con `modo: 'voz'` trae `audioUrl`. */
  mensajes: z.array(ChatMessage),
});
export type PracticeStartResponse = z.infer<typeof PracticeStartResponse>;

export const PracticeTurnRequest = TurnInput;
export type PracticeTurnRequest = z.input<typeof PracticeTurnRequest>;
export const PracticeTurnResponse = z.object({
  mensajes: z.array(ChatMessage),
  /** Intensidad emocional del ciudadano 1-4 (medidor de la llamada). */
  emocion: z.number().int().min(1).max(4).optional(),
  /** El ciudadano cerró la conversación: el front llama a `finish`. */
  listo: z.boolean(),
});
export type PracticeTurnResponse = z.infer<typeof PracticeTurnResponse>;

/**
 * Devuelve la propuesta de la IA: el front la muestra como «propuesta», nunca como nota final.
 * `propuesta: null` cuando el evaluador no logró una evaluación válida (bandera
 * `evaluacion_invalida`): el intento igual va a la bandeja y la mentora evalúa desde cero.
 */
export const PracticeFinishResponse = z.object({
  attemptId: Id,
  estado: AttemptState,
  propuesta: AiEvaluation.nullable(),
  /** Banderas del intento (de la IA y del sistema), p. ej. `evaluacion_invalida`. */
  banderas: z.array(AiFlag).optional(),
});
export type PracticeFinishResponse = z.infer<typeof PracticeFinishResponse>;

// ---------- voz ----------
export const VoicePurpose = z.enum(['diagnostico', 'clase', 'practica']);
export type VoicePurpose = z.infer<typeof VoicePurpose>;
export const VoiceSessionQuery = z.object({ proposito: VoicePurpose, refId: Id.optional() });
export type VoiceSessionQuery = z.input<typeof VoiceSessionQuery>;
/** Audio de un turno (PCM 16 bits mono 16 kHz en base64, hasta ~60 s) para la segunda pasada. */
export const VoiceTranscribeRequest = z.object({
  proposito: VoicePurpose,
  refId: Id.optional(),
  audioBase64: z.string().min(1).max(2_600_000),
  /** Lo último que dijo el personaje (ayuda a entender nombres y trámites). */
  ultimo: z.string().max(600).optional(),
  /** Texto en vivo del turno: pista para la segunda pasada (puede tener errores). */
  borrador: z.string().max(2000).optional(),
});
export type VoiceTranscribeRequest = z.input<typeof VoiceTranscribeRequest>;
/** `texto` null = sin segunda pasada (se queda el texto en vivo). */
export const VoiceTranscribeResponse = z.object({ texto: z.string().nullable() });
export type VoiceTranscribeResponse = z.infer<typeof VoiceTranscribeResponse>;
/** Credencial de corta duración: las llaves nunca llegan al navegador. */
export const VoiceSessionResponse = z.object({
  proveedor: z.literal('elevenlabs'),
  token: z.string().min(1),
  expiraEn: IsoDateTime,
  vozId: z.string().nullable(),
  /** Aditivo (frente API): true = credencial falsa del modo simulado (no sirve con ElevenLabs). */
  simulada: z.boolean().optional(),
});
export type VoiceSessionResponse = z.infer<typeof VoiceSessionResponse>;

// ---------- revisión humana ----------
export const ReviewStatus = z.enum(['pending', 'done']);
export type ReviewStatus = z.infer<typeof ReviewStatus>;
export const ReviewsQuery = z.object({ status: ReviewStatus.default('pending') });
export type ReviewsQuery = z.input<typeof ReviewsQuery>;

/** Por qué un intento sube en la bandeja (specs §3, regla 3), en ese orden. */
export const ReviewPriorityReason = z.enum([
  'baja_confianza',
  'posible_info_incorrecta',
  'diferencia_con_previos',
  'solicitud_certificado',
]);
export type ReviewPriorityReason = z.infer<typeof ReviewPriorityReason>;

export const ReviewQueueItem = z.object({
  attemptId: Id,
  servidor: PersonRef,
  caso: z.object({ id: Id, titulo: z.string() }).nullable(),
  modo: Mode,
  estado: AttemptState,
  creadoEn: IsoDateTime,
  /** null = evaluación inválida: la mentora puntúa todos los criterios (decisión `ajusta`). */
  propuesta: AiEvaluation.nullable(),
  banderas: z.array(AiFlag),
  prioridad: z.array(ReviewPriorityReason),
  /** Aditivo (frente web): conversación completa para que la mentora la lea antes de decidir. */
  transcripcion: z.array(ChatMessage).optional(),
  /**
   * Aditivo (frente API): sugerencia de Jev (TypeSafe). Solo desempata dentro del orden de
   * `prioridad` y agrega señales; nunca aprueba, califica ni certifica. Falta si Jev falló.
   */
  sugerencia: z
    .object({
      prioridad: z.enum(['revision_prioritaria', 'revision_normal', 'persona']),
      /** Texto corto para la mentora («Revisión prioritaria», «Lo decide una persona»…). */
      etiqueta: z.string(),
      /** Códigos estables para chips: `baja_confianza`, `intento_manipulacion`, `info_no_coincide`… */
      razones: z.array(z.string()),
      vinculante: z.literal(false),
    })
    .optional(),
});
export type ReviewQueueItem = z.infer<typeof ReviewQueueItem>;
export const ReviewsResponse = z.object({ items: z.array(ReviewQueueItem) });
export type ReviewsResponse = z.infer<typeof ReviewsResponse>;

export const ReviewSubmitRequest = z
  .object({
    decision: ReviewDecision,
    /** Solo al ajustar: puntaje de la mentora por criterio (los no enviados quedan como la IA). */
    ajustes: z.array(z.object({ criterio: CriterionId, puntaje: Score })).default([]),
    motivo: z.string().trim().max(2000).optional(),
    comentario: z.string().trim().max(2000).optional(),
    plan: z.array(PlanItem).default([]),
  })
  .superRefine((r, ctx) => {
    if (r.decision === 'ajusta') {
      if (r.ajustes.length === 0) {
        ctx.addIssue({ code: 'custom', message: 'Ajustar exige al menos un puntaje', path: ['ajustes'] });
      }
      if (!r.motivo) {
        ctx.addIssue({ code: 'custom', message: 'Ajustar exige motivo', path: ['motivo'] });
      }
    }
    if (r.decision === 'confirma' && r.ajustes.length > 0) {
      ctx.addIssue({ code: 'custom', message: 'Confirmar no lleva ajustes', path: ['ajustes'] });
    }
  });
export type ReviewSubmitRequest = z.input<typeof ReviewSubmitRequest>;
export const ReviewSubmitResponse = z.object({ revision: HumanReview, attempt: Attempt });
export type ReviewSubmitResponse = z.infer<typeof ReviewSubmitResponse>;

// ---------- devolución al servidor ----------
/** El servidor ve su nota, quién la validó y por qué cambió. */
export const FeedbackResponse = z.object({
  attempt: Attempt,
  propuesta: AiEvaluation.nullable(),
  revision: HumanReview.nullable(),
  validadoPor: PersonRef.nullable(),
});
export type FeedbackResponse = z.infer<typeof FeedbackResponse>;

// ---------- certificados ----------
export const CertificateResponse = z.object({ certificado: Certificate });
export type CertificateResponse = z.infer<typeof CertificateResponse>;
/** Cuerpo del 409 cuando aún no se puede certificar. */
export const CertificateNotReady = z.object({
  error: z.object({
    code: z.literal('certificado_no_disponible'),
    message: z.string(),
    details: z.object({
      unidadesPendientes: z.array(Id),
      /** Aditivo (frente API): por qué no se puede certificar todavía. */
      razon: z.enum(['faltan_unidades_validadas', 'sin_unidades_logradas']).optional(),
    }),
  }),
});
export type CertificateNotReady = z.infer<typeof CertificateNotReady>;

/**
 * Aditivo (frente web): estado del certificado SIN emitirlo (`GET /certificates/:routeId`).
 * Abrir la pantalla solo consulta; la emisión es `POST` y la pide la persona con un botón.
 * `certificado` es null mientras no se haya emitido. `unidadesPendientes` y `razon` dicen qué falta.
 */
export const CertificateStatusResponse = z.object({
  certificado: Certificate.nullable(),
  puedeSolicitar: z.boolean(),
  unidadesPendientes: z.array(Id),
  razon: z.enum(['faltan_unidades_validadas', 'sin_unidades_logradas']).nullable(),
});
export type CertificateStatusResponse = z.infer<typeof CertificateStatusResponse>;

/** Aditivo (frente API): verificación pública. Sin datos personales salvo el nombre y la ruta. */
export const CertificateVerifyResponse = z.object({
  valido: z.literal(true),
  codigo: z.string(),
  nombre: z.string(),
  ruta: z.string(),
  entidad: z.string(),
  emitidoEn: IsoDateTime,
  /** Aditivo (programa). */
  venceEn: IsoDateTime.optional(),
  vigente: z.boolean().optional(),
});
export type CertificateVerifyResponse = z.infer<typeof CertificateVerifyResponse>;

// ---------- admin: rutas (P1) ----------
export const AdminRouteResponse = z.object({
  ruta: Route,
  unidades: z.array(RouteUnit),
  /** Aditivo (frente web): unidades del catálogo con su título (para nombrarlas y agregarlas en D14). */
  catalogo: z.array(Unit).optional(),
});
export type AdminRouteResponse = z.infer<typeof AdminRouteResponse>;
/** Aditivo (frente API): rutas de la entidad de la sesión (`GET /admin/routes`) para abrir D14 y nombrar rutas en D11. */
export const AdminRoutesResponse = z.object({ rutas: z.array(Route) });
export type AdminRoutesResponse = z.infer<typeof AdminRoutesResponse>;
export const AdminRouteUpdateRequest = z.object({
  nombre: z.string().trim().min(1).optional(),
  canal: Channel.optional(),
  diagnosticoActivo: z.boolean().optional(),
  umbral: Score.optional(),
  unidades: z
    .array(z.object({ unitId: Id, orden: z.number().int().min(0), obligatoria: z.boolean() }))
    .optional(),
});
export type AdminRouteUpdateRequest = z.input<typeof AdminRouteUpdateRequest>;

// ---------- admin: tablero (aditivo, frente API) ----------
/** Filtros del tablero. La entidad sale de la sesión (admin y mentora ven solo la suya). */
export const AdminDashboardQuery = z.object({
  routeId: Id.optional(),
  desde: IsoDateTime.optional(),
  hasta: IsoDateTime.optional(),
});
export type AdminDashboardQuery = z.input<typeof AdminDashboardQuery>;

/** Las 5 consultas de `packages/analitica`. Solo ids y números; la nota que cuenta es la de la mentora. */
export const AdminDashboardResponse = z.object({
  entityId: Id,
  /** `memoria` (desarrollo) o `clickhouse`. */
  fuente: z.enum(['memoria', 'clickhouse']),
  avancePorRuta: z.array(
    z.object({
      entityId: Id,
      routeId: Id,
      inscritos: z.number().int().min(0),
      leccionesCompletadas: z.number().int().min(0),
      practicasEnviadas: z.number().int().min(0),
      practicasValidadas: z.number().int().min(0),
      servidoresConValidacion: z.number().int().min(0),
      certificados: z.number().int().min(0),
      avanceCertificacion: z.number().min(0).nullable(),
    }),
  ),
  criteriosDebiles: z.array(z.object({ criterio: CriterionId, promedioMentora: z.number().nullable(), revisiones: z.number().int().min(0) })),
  tiempoHastaValidacion: z.array(
    z.object({ entityId: Id, revisiones: z.number().int().min(0), promedioMinutos: z.number(), medianaMinutos: z.number(), maximoMinutos: z.number() }),
  ),
  tasaDeAjuste: z.array(
    z.object({
      entityId: Id,
      revisiones: z.number().int().min(0),
      ajustadas: z.number().int().min(0),
      tasaAjuste: z.number().nullable(),
      deltaPromedio: z.number().nullable(),
      sinPropuesta: z.number().int().min(0),
    }),
  ),
  certificadosEmitidos: z.array(z.object({ entityId: Id, routeId: Id, mes: z.string(), certificados: z.number().int().min(0) })),
});
export type AdminDashboardResponse = z.infer<typeof AdminDashboardResponse>;

// ---------- admin: ruta de un servidor (aditivo, frente API) ----------
/** Unidades de la ruta de un servidor: la mentora arma el plan (D15/M21) y confirma la ruta del diagnóstico. */
export const AdminLearnerRouteResponse = z.object({
  servidor: PersonRef,
  ruta: Route,
  unidades: z.array(
    z.object({
      unidad: Unit,
      orden: z.number().int().min(0),
      obligatoria: z.boolean(),
      saltada: z.boolean(),
      estado: UnitStatus,
      /** Lecciones de la unidad (para enlazar el plan a una lección). */
      lecciones: z.array(z.object({ id: Id, titulo: z.string(), tipo: Lesson.shape.tipo })),
    }),
  ),
  avance: Score,
  /** Último diagnóstico terminado (sin notas: fortalezas, focos y la sugerencia). */
  diagnostico: z
    .object({
      fortalezas: z.array(z.string()),
      focos: z.array(z.string()),
      sugerencia: DiagnosticRouteSuggestion,
      terminadoEn: IsoDateTime,
    })
    .nullable(),
});
export type AdminLearnerRouteResponse = z.infer<typeof AdminLearnerRouteResponse>;

/** La mentora o el admin confirma (misma lista) o ajusta las unidades saltadas. Solo opcionales. */
export const AdminLearnerRouteUpdateRequest = z.object({ unidadesSaltadas: z.array(Id) });
export type AdminLearnerRouteUpdateRequest = z.input<typeof AdminLearnerRouteUpdateRequest>;

/** Rutas de diagnóstico que esperan confirmación humana en la entidad. */
export const AdminPendingRoutesResponse = z.object({
  items: z.array(z.object({ servidor: PersonRef, terminadoEn: IsoDateTime, sugerencia: DiagnosticRouteSuggestion })),
});
export type AdminPendingRoutesResponse = z.infer<typeof AdminPendingRoutesResponse>;

// ---------- cuenta e intentos propios (aditivo, frente API) ----------
/** Activar la cuenta del invitado (M03/D02): confirma nombre y canal y autoriza el tratamiento de datos. */
export const MeActivateRequest = z.object({
  nombre: z.string().trim().min(1).max(120),
  canal: Channel,
  /** Debe ser true: sin autorización no se activa la cuenta. */
  autorizaDatos: z.literal(true),
});
export type MeActivateRequest = z.input<typeof MeActivateRequest>;
export const MeActivateResponse = z.object({ usuario: User, activadaEn: IsoDateTime });
export type MeActivateResponse = z.infer<typeof MeActivateResponse>;

/** Prácticas propias con su estado. La nota solo aparece si una persona la validó. */
export const MyAttemptsResponse = z.object({
  intentos: z.array(
    z.object({
      attemptId: Id,
      caso: z.object({ id: Id, titulo: z.string() }).nullable(),
      modo: Mode,
      estado: AttemptState,
      creadoEn: IsoDateTime,
      validado: z.boolean(),
      /** null mientras no la valide una persona. */
      totalFinal: Score.nullable(),
      validadoPor: PersonRef.nullable(),
      /** Ruta de la API con la devolución completa (`GET /api/me/feedback/:attemptId`). */
      devolucion: z.string(),
    }),
  ),
});
export type MyAttemptsResponse = z.infer<typeof MyAttemptsResponse>;

/** Reenvío de la invitación a quien aún no ha entrado. */
export const AdminResendInvitationResponse = z.object({ usuario: User, invitacionEnviada: z.boolean(), estadoAcceso: AccessState });
export type AdminResendInvitationResponse = z.infer<typeof AdminResendInvitationResponse>;

// ---------- admin: casos desde trámites reales (aditivo, frente API) ----------
/** Trámites SUIT (Croma o fichas guardadas) para elegir de dónde sale un caso. */
export const AdminTramitesQuery = z.object({ texto: z.string().trim().max(300).default('') });
export type AdminTramitesQuery = z.input<typeof AdminTramitesQuery>;
export const AdminTramitesResponse = z.object({
  asOf: z.string().nullable(),
  resultados: z.array(z.object({ id: z.string(), nombre: z.string(), entidad: z.string(), ejemplo: z.boolean() })),
});
export type AdminTramitesResponse = z.infer<typeof AdminTramitesResponse>;

export const AdminCaseFromTramiteRequest = z.object({
  tramiteId: z.string().trim().min(1),
  /** Unidad de la ruta a la que pertenece el caso. */
  unitId: Id,
  canal: Channel.optional(),
});
export type AdminCaseFromTramiteRequest = z.input<typeof AdminCaseFromTramiteRequest>;

/** Caso propuesto desde una ficha SUIT. Nace en `borrador`: no aparece en la práctica hasta que una persona lo aprueba. */
export const AdminCaseDraft = z.object({
  caso: Case,
  estado: z.enum(['borrador', 'aprobado']),
  canal: Channel,
  /** Lo que el servidor debería decir; sale solo de la ficha y termina con la fuente citada. */
  datosCorrectos: z.array(z.string()),
  fuente: z.object({
    tramite: z.string(),
    entidad: z.string(),
    enlace: z.url(),
    asOf: z.string().nullable(),
    ejemplo: z.boolean(),
  }),
  advertencias: z.array(z.string()),
  propuestoPor: z.enum(['generador', 'ia']),
  creadoPor: PersonRef.nullable(),
  aprobadoPor: PersonRef.nullable(),
  aprobadoEn: IsoDateTime.nullable(),
});
export type AdminCaseDraft = z.infer<typeof AdminCaseDraft>;
export const AdminCaseDraftResponse = z.object({ caso: AdminCaseDraft });
export type AdminCaseDraftResponse = z.infer<typeof AdminCaseDraftResponse>;
export const AdminCasesQuery = z.object({ estado: z.enum(['borrador', 'aprobado']).optional() });
export type AdminCasesQuery = z.input<typeof AdminCasesQuery>;
export const AdminCasesResponse = z.object({
  casos: z.array(AdminCaseDraft),
  /** Aditivo (frente web): unidades de la entidad para elegir a cuál va el caso nuevo (D13). */
  unidades: z.array(Unit).optional(),
});
export type AdminCasesResponse = z.infer<typeof AdminCasesResponse>;
