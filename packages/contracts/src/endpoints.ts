import type { z } from 'zod';
import * as A from './api';

/**
 * Registro de endpoints (specs §6). La API registra sus rutas con estos esquemas y el
 * cliente http arma las URL y valida las respuestas con ellos. Las rutas incluyen `/api`;
 * los parámetros van como `:nombre`.
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT';

export interface EndpointDef {
  readonly method: HttpMethod;
  readonly path: `/api/${string}`;
  readonly body?: z.ZodType;
  readonly query?: z.ZodType;
  readonly response: z.ZodType;
}

export const endpoints = {
  health: { method: 'GET', path: '/api/health', response: A.HealthResponse },

  authCode: { method: 'POST', path: '/api/auth/code', body: A.AuthCodeRequest, response: A.AuthCodeResponse },
  authVerify: { method: 'POST', path: '/api/auth/verify', body: A.AuthVerifyRequest, response: A.AuthVerifyResponse },
  authMe: { method: 'GET', path: '/api/auth/me', response: A.AuthMeResponse },
  authLogout: { method: 'POST', path: '/api/auth/logout', response: A.AuthLogoutResponse },

  adminCreateUser: { method: 'POST', path: '/api/admin/users', body: A.AdminCreateUserRequest, response: A.AdminCreateUserResponse },
  adminListUsers: { method: 'GET', path: '/api/admin/users', query: A.AdminListUsersQuery, response: A.AdminListUsersResponse },

  diagnosticStart: { method: 'POST', path: '/api/diagnostic/start', body: A.DiagnosticStartRequest, response: A.DiagnosticStartResponse },
  diagnosticTurn: { method: 'POST', path: '/api/diagnostic/:id/turn', body: A.DiagnosticTurnRequest, response: A.DiagnosticTurnResponse },
  diagnosticFinish: { method: 'POST', path: '/api/diagnostic/:id/finish', response: A.DiagnosticFinishResponse },

  myRoute: { method: 'GET', path: '/api/me/route', response: A.MyRouteResponse },

  getLesson: { method: 'GET', path: '/api/lessons/:id', response: A.LessonResponse },
  answerLesson: { method: 'POST', path: '/api/lessons/:id/answer', body: A.LessonAnswerRequest, response: A.LessonAnswerResponse },

  practiceStart: { method: 'POST', path: '/api/practice/start', body: A.PracticeStartRequest, response: A.PracticeStartResponse },
  practiceTurn: { method: 'POST', path: '/api/practice/:id/turn', body: A.PracticeTurnRequest, response: A.PracticeTurnResponse },
  practiceFinish: { method: 'POST', path: '/api/practice/:id/finish', response: A.PracticeFinishResponse },

  voiceSession: { method: 'GET', path: '/api/voice/session', query: A.VoiceSessionQuery, response: A.VoiceSessionResponse },

  listReviews: { method: 'GET', path: '/api/reviews', query: A.ReviewsQuery, response: A.ReviewsResponse },
  submitReview: { method: 'POST', path: '/api/reviews/:attemptId', body: A.ReviewSubmitRequest, response: A.ReviewSubmitResponse },

  myFeedback: { method: 'GET', path: '/api/me/feedback/:attemptId', response: A.FeedbackResponse },

  issueCertificate: { method: 'POST', path: '/api/certificates/:routeId', response: A.CertificateResponse },

  adminGetRoute: { method: 'GET', path: '/api/admin/routes/:id', response: A.AdminRouteResponse },
  adminUpdateRoute: { method: 'PUT', path: '/api/admin/routes/:id', body: A.AdminRouteUpdateRequest, response: A.AdminRouteResponse },

  // Aditivos (frente API, segunda tanda).
  adminDashboard: { method: 'GET', path: '/api/admin/dashboard', query: A.AdminDashboardQuery, response: A.AdminDashboardResponse },
  adminLearnerRoute: { method: 'GET', path: '/api/admin/servidores/:userId/ruta', response: A.AdminLearnerRouteResponse },
  adminUpdateLearnerRoute: { method: 'PUT', path: '/api/admin/servidores/:userId/ruta', body: A.AdminLearnerRouteUpdateRequest, response: A.AdminLearnerRouteResponse },
  adminPendingRoutes: { method: 'GET', path: '/api/admin/rutas/pendientes', response: A.AdminPendingRoutesResponse },
  verifyCertificate: { method: 'GET', path: '/api/certificates/:code/verificar', response: A.CertificateVerifyResponse },
  meActivate: { method: 'POST', path: '/api/me/activar', body: A.MeActivateRequest, response: A.MeActivateResponse },
  myAttempts: { method: 'GET', path: '/api/me/attempts', response: A.MyAttemptsResponse },
  adminResendInvitation: { method: 'POST', path: '/api/admin/users/:id/reenviar', response: A.AdminResendInvitationResponse },
  adminTramites: { method: 'GET', path: '/api/admin/tramites', query: A.AdminTramitesQuery, response: A.AdminTramitesResponse },
  adminCases: { method: 'GET', path: '/api/admin/cases', query: A.AdminCasesQuery, response: A.AdminCasesResponse },
  adminCaseFromTramite: { method: 'POST', path: '/api/admin/cases/desde-tramite', body: A.AdminCaseFromTramiteRequest, response: A.AdminCaseDraftResponse },
  adminApproveCase: { method: 'POST', path: '/api/admin/cases/:id/aprobar', response: A.AdminCaseDraftResponse },

  // Aditivo (frente web, tercera tanda): estado del certificado sin emitirlo.
  certificateStatus: { method: 'GET', path: '/api/certificates/:routeId', response: A.CertificateStatusResponse },

  // Aditivo (frente API, tercera tanda): rutas de la entidad.
  adminListRoutes: { method: 'GET', path: '/api/admin/routes', response: A.AdminRoutesResponse },
} as const satisfies Record<string, EndpointDef>;

export type EndpointName = keyof typeof endpoints;

/** Sustituye `:param` en una ruta. Lanza si falta un parámetro. */
export const buildPath = (path: string, params: Record<string, string> = {}): string =>
  path.replace(/:([A-Za-z]+)/g, (_, key: string) => {
    const value = params[key];
    if (value === undefined) throw new Error(`Falta el parámetro :${key} en ${path}`);
    return encodeURIComponent(value);
  });
