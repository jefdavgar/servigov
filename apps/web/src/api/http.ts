import type { z } from 'zod';
import { ApiError, ApiErrorBody, buildPath, endpoints, type ApiClient, type EndpointName } from '@servigov/contracts';

type ResponseOf<N extends EndpointName> = z.output<(typeof endpoints)[N]['response']>;

interface CallOptions {
  params?: Record<string, string>;
  body?: unknown;
  query?: object;
}

/** Cliente real: fetch a `/api` con cookie de sesión; valida cada respuesta con su esquema. */
export function createHttpClient(baseUrl = '', fetchImpl: typeof fetch = (...a) => fetch(...a)): ApiClient {
  async function call<N extends EndpointName>(name: N, opts: CallOptions = {}): Promise<ResponseOf<N>> {
    const def = endpoints[name];
    let url = baseUrl + buildPath(def.path, opts.params);
    if (opts.query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.query)) if (v !== undefined && v !== null) qs.set(k, String(v));
      if (qs.size > 0) url += `?${qs.toString()}`;
    }
    // La API responde 400 a un POST/PUT con JSON vacío: sin cuerpo se manda `{}`.
    const body = opts.body ?? (def.method === 'POST' || def.method === 'PUT' ? {} : undefined);
    const hasBody = body !== undefined;
    const res = await fetchImpl(url, {
      method: def.method,
      credentials: 'include',
      headers: hasBody ? { 'content-type': 'application/json' } : {},
      body: hasBody ? JSON.stringify(body) : null,
    });
    const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const err = ApiErrorBody.safeParse(data);
      if (err.success) throw new ApiError(res.status, err.data.error.code, err.data.error.message, err.data.error.details);
      throw new ApiError(res.status, 'http_error', res.statusText || `HTTP ${res.status}`, data);
    }
    const parsed = def.response.safeParse(data);
    if (!parsed.success) throw new ApiError(502, 'respuesta_invalida', `Respuesta fuera de contrato en ${name}`, parsed.error.issues);
    return parsed.data as ResponseOf<N>;
  }

  return {
    health: () => call('health'),
    authCode: (body) => call('authCode', { body }),
    authVerify: (body) => call('authVerify', { body }),
    authMe: () => call('authMe'),
    authLogout: () => call('authLogout'),
    adminCreateUser: (body) => call('adminCreateUser', { body }),
    adminListUsers: (query) => call('adminListUsers', { query }),
    diagnosticStart: (body) => call('diagnosticStart', { body }),
    diagnosticTurn: (id, body) => call('diagnosticTurn', { params: { id }, body }),
    diagnosticFinish: (id) => call('diagnosticFinish', { params: { id } }),
    myRoute: () => call('myRoute'),
    getLesson: (id) => call('getLesson', { params: { id } }),
    answerLesson: (id, body) => call('answerLesson', { params: { id }, body }),
    lessonOpen: (id, body) => call('lessonOpen', { params: { id }, body }),
    practiceStart: (body) => call('practiceStart', { body }),
    practiceTurn: (id, body) => call('practiceTurn', { params: { id }, body }),
    practiceFinish: (id) => call('practiceFinish', { params: { id } }),
    voiceSession: (query) => call('voiceSession', { query }),
    voiceTranscribe: (body) => call('voiceTranscribe', { body }),
    listReviews: (query) => call('listReviews', { query }),
    submitReview: (attemptId, body) => call('submitReview', { params: { attemptId }, body }),
    myFeedback: (attemptId) => call('myFeedback', { params: { attemptId } }),
    myAttempts: () => call('myAttempts'),
    issueCertificate: (routeId) => call('issueCertificate', { params: { routeId } }),
    certificateStatus: (routeId) => call('certificateStatus', { params: { routeId } }),
    verifyCertificate: (code) => call('verifyCertificate', { params: { code } }),
    meActivate: (body) => call('meActivate', { body }),
    adminResendInvitation: (id) => call('adminResendInvitation', { params: { id } }),
    adminTramites: (query) => call('adminTramites', { query }),
    adminCases: (query) => call('adminCases', { query }),
    adminCaseFromTramite: (body) => call('adminCaseFromTramite', { body }),
    adminApproveCase: (id) => call('adminApproveCase', { params: { id } }),
    adminListRoutes: () => call('adminListRoutes'),
    adminGetRoute: (id) => call('adminGetRoute', { params: { id } }),
    adminUpdateRoute: (id, body) => call('adminUpdateRoute', { params: { id }, body }),
    adminDashboard: (query) => call('adminDashboard', { query }),
    adminLearnerRoute: (userId) => call('adminLearnerRoute', { params: { userId } }),
    adminUpdateLearnerRoute: (userId, body) => call('adminUpdateLearnerRoute', { params: { userId }, body }),
    adminPendingRoutes: () => call('adminPendingRoutes'),
    // Programa «Cuidadores de la Confianza».
    myProgress: () => call('myProgress'),
    updateReminder: (body) => call('updateReminder', { body }),
    answerRepaso: (id, body) => call('answerRepaso', { params: { id }, body }),
    startSession: (body) => call('startSession', { body }),
    rateSession: (id, body) => call('rateSession', { params: { id }, body }),
    apoyoContent: () => call('apoyoContent'),
    apoyoUso: (body) => call('apoyoUso', { body }),
    createReport: (body) => call('createReport', { body }),
    myReports: () => call('myReports'),
    contentReports: (query) => call('contentReports', { query }),
    updateReport: (id, body) => call('updateReport', { params: { id }, body }),
    reportToCase: (id) => call('reportToCase', { params: { id } }),
    proposeActivity: (body) => call('proposeActivity', { body }),
    entityActivities: () => call('entityActivities'),
    updateActivity: (id, body) => call('updateActivity', { params: { id }, body }),
    submitActivity: (id) => call('submitActivity', { params: { id } }),
    pendingActivities: () => call('pendingActivities'),
    reviewActivity: (id, body) => call('reviewActivity', { params: { id }, body }),
    myActivities: () => call('myActivities'),
    attendActivity: (id) => call('attendActivity', { params: { id } }),
    puntos: () => call('puntos'),
    agendaSemana: (query) => call('agendaSemana', { query: query ?? {} }),
    mySessions: () => call('mySessions'),
    bookSession: (body) => call('bookSession', { body }),
    rescheduleSession: (id, body) => call('rescheduleSession', { params: { id }, body }),
    cancelSession: (id) => call('cancelSession', { params: { id } }),
    entitySessions: (query) => call('entitySessions', { query: query ?? {} }),
    programDashboard: (query) => call('programDashboard', { query }),
    programMetrics: (query) => call('programMetrics', { query }),
  };
}
