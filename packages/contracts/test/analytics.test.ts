import { describe, expect, it } from 'vitest';
import { ANALYTICS_EVENT_TYPES, AnalyticsEvent } from '../src';

const base = { id: 'e1', userId: 'u1', entityId: 'ent1', creadoEn: '2026-12-12T15:00:00.000Z' };
const puntajes = ['empatia', 'claridad', 'informacion_correcta', 'cierre'].map((criterio) => ({ criterio, ia: 70, mentora: 80 }));

describe('AnalyticsEvent', () => {
  it('acepta un evento por tipo con su payload', () => {
    expect(ANALYTICS_EVENT_TYPES).toContain('practica_validada');
    const ok = AnalyticsEvent.safeParse({
      ...base,
      tipo: 'practica_validada',
      payload: { attemptId: 'a1', routeId: 'r1', unitId: 'un1', mentorId: 'm1', decision: 'ajusta', puntajes, totalIa: 70, totalFinal: 80 },
    });
    expect(ok.success).toBe(true);
  });

  it('rechaza correos o nombres en el payload, tipos desconocidos y criterios repetidos', () => {
    expect(AnalyticsEvent.safeParse({ ...base, tipo: 'ruta_asignada', payload: { routeId: 'r1', email: 'a@b.co' } }).success).toBe(false);
    expect(AnalyticsEvent.safeParse({ ...base, tipo: 'otro', payload: {} }).success).toBe(false);
    const repetidos = puntajes.map((p) => ({ ...p, criterio: 'empatia' }));
    expect(
      AnalyticsEvent.safeParse({
        ...base,
        tipo: 'practica_validada',
        payload: { attemptId: 'a1', routeId: 'r1', unitId: 'un1', mentorId: 'm1', decision: 'confirma', puntajes: repetidos, totalIa: 70, totalFinal: 70 },
      }).success,
    ).toBe(false);
  });
});
