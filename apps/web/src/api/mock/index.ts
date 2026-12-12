import { ApiError, type ApiClient, type User } from '@servigov/contracts';

/*
 * Cliente simulado: permite construir pantallas sin API. Stub mínimo tipado;
 * el frente web lo completa con datos ficticios por pantalla. Lo pendiente
 * rechaza con ApiError 501 `mock_pendiente`.
 */

export const DEMO_USER: User = {
  id: 'u-demo-1',
  entityId: 'e-demo-1',
  email: 'andrea.rincon@ejemplo.gov.co',
  nombre: 'Andrea Rincón',
  rol: 'servidor',
  canal: 'presencial',
  mentorId: 'u-demo-mentora',
};

const pendiente = (name: string) => (): Promise<never> =>
  Promise.reject(new ApiError(501, 'mock_pendiente', `Mock pendiente: ${name}`));

export function createMockClient(): ApiClient {
  return {
    health: async () => ({ ok: true, version: 'mock' }),
    authCode: async () => ({ enviado: true, venceEn: new Date(Date.now() + 10 * 60_000).toISOString() }),
    authVerify: async ({ email }) => ({ usuario: { ...DEMO_USER, email }, primeraVez: true }),
    adminCreateUser: pendiente('adminCreateUser'),
    adminListUsers: pendiente('adminListUsers'),
    diagnosticStart: pendiente('diagnosticStart'),
    diagnosticTurn: pendiente('diagnosticTurn'),
    diagnosticFinish: pendiente('diagnosticFinish'),
    myRoute: pendiente('myRoute'),
    getLesson: pendiente('getLesson'),
    answerLesson: pendiente('answerLesson'),
    practiceStart: pendiente('practiceStart'),
    practiceTurn: pendiente('practiceTurn'),
    practiceFinish: pendiente('practiceFinish'),
    voiceSession: pendiente('voiceSession'),
    listReviews: pendiente('listReviews'),
    submitReview: pendiente('submitReview'),
    myFeedback: pendiente('myFeedback'),
    issueCertificate: pendiente('issueCertificate'),
    adminGetRoute: pendiente('adminGetRoute'),
    adminUpdateRoute: pendiente('adminUpdateRoute'),
  };
}
