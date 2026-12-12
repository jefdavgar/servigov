import type * as A from './api';
import type { Id } from './common';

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

  practiceStart(body: A.PracticeStartRequest): Promise<A.PracticeStartResponse>;
  practiceTurn(id: Id, body: A.PracticeTurnRequest): Promise<A.PracticeTurnResponse>;
  practiceFinish(id: Id): Promise<A.PracticeFinishResponse>;

  voiceSession(query: A.VoiceSessionQuery): Promise<A.VoiceSessionResponse>;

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
