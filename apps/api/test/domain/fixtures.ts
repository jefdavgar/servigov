import { CRITERIA, EXAMPLE_AI_EVALUATION, type Attempt, type AttemptState, type HumanReview } from '@servigov/contracts';

export const NOW = new Date('2026-12-12T15:00:00.000Z');

export const attempt = (over: Partial<Attempt> = {}): Attempt => ({
  id: 'a1',
  userId: 'u1',
  lessonId: null,
  caseId: 'c1',
  modo: 'chat',
  transcripcion: [],
  audioUrl: null,
  estado: 'en_curso' as AttemptState,
  creadoEn: NOW.toISOString(),
  ...over,
});

export const review = (totalFinal: number, over: Partial<HumanReview> = {}): HumanReview => ({
  attemptId: 'a1',
  mentorId: 'm1',
  decision: 'confirma',
  puntajesFinales: CRITERIA.map((c) => ({ criterio: c, puntajeIa: totalFinal, puntajeMentora: totalFinal })),
  totalFinal,
  motivo: null,
  comentario: null,
  plan: [],
  revisadoEn: NOW.toISOString(),
  ...over,
});

export const evaluation = (over: Partial<typeof EXAMPLE_AI_EVALUATION> = {}) => ({ ...EXAMPLE_AI_EVALUATION, ...over });
