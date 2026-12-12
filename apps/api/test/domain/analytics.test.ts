import { describe, expect, it } from 'vitest';
import { CRITERIA } from '@servigov/contracts';
import { iaScores, toAnalyticsEvent, validatedScores } from '../../src/domain/analytics';
import { evaluation, NOW, review } from './fixtures';

const base = { id: 'e1', userId: 'u1', entityId: 'ent1', creadoEn: NOW.toISOString() };

describe('copia a la analítica (AnalyticsEvent estricto)', () => {
  it('toma solo los campos del contrato: nada de correos, nombres ni campos internos', () => {
    const ev = toAnalyticsEvent({
      ...base,
      tipo: 'leccion_completada',
      payload: { routeId: 'r1', unitId: 'un1', lessonId: 'l1', email: 'x@y.co', nombre: 'Laura' },
    });
    expect(ev).toEqual({ ...base, tipo: 'leccion_completada', payload: { routeId: 'r1', unitId: 'un1', lessonId: 'l1' } });
  });

  it('práctica enviada: puntajes de la IA por criterio y modelo fuera de la copia', () => {
    const e = evaluation();
    const ev = toAnalyticsEvent({
      ...base,
      tipo: 'practica_enviada',
      payload: { attemptId: 'a1', routeId: 'r1', unitId: 'un1', caseId: 'c1', puntajesIa: iaScores(e), totalIa: e.total, confianza: e.confianza, modelo: 'm' },
    });
    expect(ev?.tipo).toBe('practica_enviada');
    expect(ev && 'modelo' in ev.payload).toBe(false);
  });

  it('práctica validada: nota IA (o null) y nota de la mentora por criterio', () => {
    const r = review(80, { puntajesFinales: CRITERIA.map((c) => ({ criterio: c, puntajeIa: null, puntajeMentora: 80 })) });
    expect(validatedScores(r)).toEqual(CRITERIA.map((c) => ({ criterio: c, ia: null, mentora: 80 })));
    const ev = toAnalyticsEvent({
      ...base,
      tipo: 'practica_validada',
      payload: { attemptId: 'a1', routeId: 'r1', unitId: 'un1', mentorId: 'm1', decision: 'ajusta', puntajes: validatedScores(r), totalIa: null, totalFinal: 80 },
    });
    expect(ev?.payload).toMatchObject({ totalIa: null, totalFinal: 80 });
  });

  it('eventos que no son del tablero o incompletos no se copian (null, sin lanzar)', () => {
    expect(toAnalyticsEvent({ ...base, tipo: 'codigo_pedido', payload: {} })).toBeNull();
    expect(toAnalyticsEvent({ ...base, tipo: 'practica_enviada', payload: { attemptId: 'a1' } })).toBeNull();
    expect(toAnalyticsEvent({ ...base, tipo: 'certificado_emitido', payload: { certificateId: 'c', routeId: 'r' } })).toBeNull();
  });
});
