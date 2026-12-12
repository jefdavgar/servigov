import type * as A from './api';
import type { Id } from './common';
import type * as P from './programa';
import type * as M from './metricas';
import type * as G from './agenda';

/**
 * Cliente de la API que usa el front. Un método por endpoint de `endpoints`.
 * Dos implementaciones en `apps/web/src/api`: `mock` (por defecto) y `http`.
 * Los errores se lanzan como `ApiError`.
 */
export interface ApiClient {
  health(): Promise<A.HealthResponse>;

  authCode(body: A.AuthCodeRequest): Promise<A.AuthCodeResponse>;
  authVerify(body: A.AuthVerifyRequest): Promise<A.AuthVerifyResponse>;
  authMe(): Promise<A.AuthMeResponse>;
  authLogout(): Promise<A.AuthLogoutResponse>;

  adminCreateUser(body: A.AdminCreateUserRequest): Promise<A.AdminCreateUserResponse>;
  adminListUsers(query?: A.AdminListUsersQuery): Promise<A.AdminListUsersResponse>;

  diagnosticStart(body: A.DiagnosticStartRequest): Promise<A.DiagnosticStartResponse>;
  diagnosticTurn(id: Id, body: A.DiagnosticTurnRequest): Promise<A.DiagnosticTurnResponse>;
  diagnosticFinish(id: Id): Promise<A.DiagnosticFinishResponse>;

  myRoute(): Promise<A.MyRouteResponse>;

  getLesson(id: Id): Promise<A.LessonResponse>;
  answerLesson(id: Id, body: A.LessonAnswerRequest): Promise<A.LessonAnswerResponse>;
  /** Aditivo (voz en vivo): lo que dice Sofía al empezar la clase en vivo (con audio por voz). Opcional: el simulador no lo tiene. */
  lessonOpen?(id: Id, body: A.LessonOpenRequest): Promise<A.LessonOpenResponse>;

  practiceStart(body: A.PracticeStartRequest): Promise<A.PracticeStartResponse>;
  practiceTurn(id: Id, body: A.PracticeTurnRequest): Promise<A.PracticeTurnResponse>;
  practiceFinish(id: Id): Promise<A.PracticeFinishResponse>;

  voiceSession(query: A.VoiceSessionQuery): Promise<A.VoiceSessionResponse>;
  /** Segunda pasada de un turno de voz (opcional: el cliente simulado no la tiene). */
  voiceTranscribe?(body: A.VoiceTranscribeRequest): Promise<A.VoiceTranscribeResponse>;

  listReviews(query?: A.ReviewsQuery): Promise<A.ReviewsResponse>;
  submitReview(attemptId: Id, body: A.ReviewSubmitRequest): Promise<A.ReviewSubmitResponse>;

  myFeedback(attemptId: Id): Promise<A.FeedbackResponse>;

  issueCertificate(routeId: Id): Promise<A.CertificateResponse>;

  /** P1 */
  adminGetRoute(id: Id): Promise<A.AdminRouteResponse>;
  /** P1 */
  adminUpdateRoute(id: Id, body: A.AdminRouteUpdateRequest): Promise<A.AdminRouteResponse>;

  // Aditivos (frente API, segunda tanda): opcionales hasta que el front los implemente.
  adminDashboard?(query?: A.AdminDashboardQuery): Promise<A.AdminDashboardResponse>;
  adminLearnerRoute?(userId: Id): Promise<A.AdminLearnerRouteResponse>;
  adminUpdateLearnerRoute?(userId: Id, body: A.AdminLearnerRouteUpdateRequest): Promise<A.AdminLearnerRouteResponse>;
  adminPendingRoutes?(): Promise<A.AdminPendingRoutesResponse>;
  /** Público, sin sesión. */
  verifyCertificate?(code: string): Promise<A.CertificateVerifyResponse>;
  meActivate?(body: A.MeActivateRequest): Promise<A.MeActivateResponse>;
  myAttempts?(): Promise<A.MyAttemptsResponse>;
  adminResendInvitation?(userId: Id): Promise<A.AdminResendInvitationResponse>;
  adminTramites?(query?: A.AdminTramitesQuery): Promise<A.AdminTramitesResponse>;
  adminCases?(query?: A.AdminCasesQuery): Promise<A.AdminCasesResponse>;
  adminCaseFromTramite?(body: A.AdminCaseFromTramiteRequest): Promise<A.AdminCaseDraftResponse>;
  adminApproveCase?(caseId: Id): Promise<A.AdminCaseDraftResponse>;
  /** Aditivo (frente web): consulta el certificado sin emitirlo. */
  certificateStatus?(routeId: Id): Promise<A.CertificateStatusResponse>;
  /** Aditivo (frente API): rutas de la entidad (admin, contenido y mentora). */
  adminListRoutes?(): Promise<A.AdminRoutesResponse>;

  // ---- programa «Cuidadores de la Confianza» (12-dic) ----
  myProgress?(): Promise<P.MyProgressResponse>;
  updateReminder?(body: P.ReminderPrefs): Promise<P.ReminderPrefs>;
  answerRepaso?(repasoId: Id, body: P.RepasoAnswerRequest): Promise<P.RepasoAnswerResponse>;
  startSession?(body: P.SessionStartRequest): Promise<P.OkResponse>;
  rateSession?(sesionId: Id, body: P.SessionRateRequest): Promise<P.OkResponse>;
  apoyoContent?(): Promise<P.ApoyoContentResponse>;
  apoyoUso?(body: P.ApoyoUsoRequest): Promise<P.OkResponse>;
  createReport?(body: P.ReportCreateRequest): Promise<{ reporte: P.Report }>;
  myReports?(): Promise<{ reportes: P.Report[] }>;
  contentReports?(query?: P.ReportsQuery): Promise<{ reportes: P.Report[] }>;
  updateReport?(reportId: Id, body: P.ReportUpdateRequest): Promise<{ reporte: P.Report }>;
  reportToCase?(reportId: Id): Promise<A.AdminCaseDraftResponse>;
  proposeActivity?(body: P.ActivityProposalRequest): Promise<{ actividad: P.Activity }>;
  entityActivities?(): Promise<{ actividades: P.Activity[] }>;
  updateActivity?(activityId: Id, body: P.ActivityUpdateRequest): Promise<{ actividad: P.Activity }>;
  submitActivity?(activityId: Id): Promise<{ actividad: P.Activity }>;
  pendingActivities?(): Promise<{ actividades: P.Activity[] }>;
  reviewActivity?(activityId: Id, body: P.ActivityReviewRequest): Promise<{ actividad: P.Activity }>;
  myActivities?(): Promise<{ actividades: P.Activity[] }>;
  attendActivity?(activityId: Id): Promise<{ actividad: P.Activity }>;
  puntos?(): Promise<P.PuntosResponse>;
  programDashboard?(query?: P.ProgramDashboardQuery): Promise<P.ProgramDashboardResponse>;
  programMetrics?(query?: M.MetricasQuery): Promise<M.MetricasRetoResponse>;
  agendaSemana?(query?: G.AgendaSemanaQuery): Promise<G.AgendaSemanaResponse>;
  mySessions?(): Promise<G.MisSesionesResponse>;
  bookSession?(body: G.SesionRequest): Promise<G.SesionResponse>;
  rescheduleSession?(sessionId: Id, body: G.SesionRequest): Promise<G.SesionResponse>;
  cancelSession?(sessionId: Id): Promise<G.SesionResponse>;
  entitySessions?(query?: G.EntidadSesionesQuery): Promise<G.EntidadSesionesResponse>;
}

/** Error que lanzan ambas implementaciones del cliente. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
