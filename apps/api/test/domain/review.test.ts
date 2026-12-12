import { describe, expect, it } from 'vitest';
import { EXAMPLE_AI_EVALUATION, HumanReview, ReviewSubmitRequest } from '@servigov/contracts';
import { buildHumanReview, canReview, ReviewRuleError } from '../../src/domain/review';
import { buildFeedback } from '../../src/domain/feedback';
import { attempt, NOW, review } from './fixtures';

const base = { attemptId: 'a1', mentorId: 'm1', evaluacion: EXAMPLE_AI_EVALUATION, now: NOW };

describe('buildHumanReview', () => {
  it('confirma: guarda nota IA = nota mentora por criterio y el total de la IA', () => {
    const r = HumanReview.parse(buildHumanReview({ ...base, request: ReviewSubmitRequest.parse({ decision: 'confirma' }) }));
    expect(r.totalFinal).toBe(86);
    expect(r.puntajesFinales).toContainEqual({ criterio: 'empatia', puntajeIa: 92, puntajeMentora: 92 });
    expect(r.motivo).toBeNull();
  });

  it('ajusta: guarda ambas notas por criterio, motivo, y mueve el total con la diferencia', () => {
    const r = buildHumanReview({
      ...base,
      request: { decision: 'ajusta', ajustes: [{ criterio: 'informacion_correcta', puntaje: 38 }], motivo: 'El requisito citado no existe', plan: [] },
    });
    expect(r.puntajesFinales).toContainEqual({ criterio: 'informacion_correcta', puntajeIa: 78, puntajeMentora: 38 });
    expect(r.puntajesFinales).toContainEqual({ criterio: 'empatia', puntajeIa: 92, puntajeMentora: 92 });
    expect(r.totalFinal).toBe(76);
    expect(r.motivo).toBe('El requisito citado no existe');
    expect(r.decision).toBe('ajusta');
  });

  it('ajuste sin motivo o sin puntajes se rechaza (también si llega sin pasar por zod)', () => {
    expect(() =>
      buildHumanReview({ ...base, request: { decision: 'ajusta', ajustes: [{ criterio: 'cierre', puntaje: 50 }], motivo: '  ', plan: [] } }),
    ).toThrow(ReviewRuleError);
    expect(() => buildHumanReview({ ...base, request: { decision: 'ajusta', ajustes: [], motivo: 'x', plan: [] } })).toThrow(/puntaje/);
    expect(() =>
      buildHumanReview({ ...base, request: { decision: 'confirma', ajustes: [{ criterio: 'cierre', puntaje: 50 }], plan: [] } }),
    ).toThrow(ReviewRuleError);
    expect(() =>
      buildHumanReview({
        ...base,
        request: { decision: 'ajusta', ajustes: [{ criterio: 'cierre', puntaje: 50 }, { criterio: 'cierre', puntaje: 60 }], motivo: 'x', plan: [] },
      }),
    ).toThrow(/repetido/);
    expect(ReviewSubmitRequest.safeParse({ decision: 'ajusta', ajustes: [{ criterio: 'cierre', puntaje: 50 }] }).success).toBe(false);
  });
});

describe('buildHumanReview sin propuesta (evaluacion_invalida)', () => {
  const none = { ...base, evaluacion: null };
  const all = (['empatia', 'claridad', 'informacion_correcta', 'cierre'] as const).map((criterio, i) => ({ criterio, puntaje: 60 + i * 10 }));
  it('la mentora puntúa todo: nota IA null, total = promedio de la mentora', () => {
    const r = HumanReview.parse(buildHumanReview({ ...none, request: { decision: 'ajusta', ajustes: all, motivo: 'La IA no pudo evaluar', plan: [] } }));
    expect(r.puntajesFinales).toContainEqual({ criterio: 'empatia', puntajeIa: null, puntajeMentora: 60 });
    expect(r.totalFinal).toBe(75);
  });
  it('no se puede confirmar ni dejar criterios sin puntaje', () => {
    expect(() => buildHumanReview({ ...none, request: { decision: 'confirma', plan: [] } })).toThrow(/propuesta/);
    expect(() =>
      buildHumanReview({ ...none, request: { decision: 'ajusta', ajustes: all.slice(1), motivo: 'x', plan: [] } }),
    ).toThrow(/todos los criterios/);
  });
});

describe('canReview', () => {
  it('solo una mentora de la misma entidad', () => {
    expect(canReview({ rol: 'mentora', entityId: 'e1' }, { entityId: 'e1' })).toBe(true);
    expect(canReview({ rol: 'mentora', entityId: 'e2' }, { entityId: 'e1' })).toBe(false);
    expect(canReview({ rol: 'admin', entityId: 'e1' }, { entityId: 'e1' })).toBe(false);
    expect(canReview({ rol: 'servidor', entityId: 'e1' }, { entityId: 'e1' })).toBe(false);
  });
});

describe('buildFeedback', () => {
  const mentor = { id: 'm1', nombre: 'Marta' };
  it('sin validación: propuesta visible, sin revisión ni validador (nunca nota definitiva)', () => {
    const f = buildFeedback({ attempt: attempt({ estado: 'en_revision' }), propuesta: EXAMPLE_AI_EVALUATION, revision: review(50), mentor });
    expect(f).toMatchObject({ propuesta: EXAMPLE_AI_EVALUATION, revision: null, validadoPor: null });
  });
  it('validado: revisión con motivo y quién validó', () => {
    const f = buildFeedback({ attempt: attempt({ estado: 'validado' }), propuesta: EXAMPLE_AI_EVALUATION, revision: review(70, { motivo: 'm' }), mentor });
    expect(f.revision?.motivo).toBe('m');
    expect(f.validadoPor).toEqual(mentor);
  });
});
