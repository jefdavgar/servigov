import { describe, expect, it } from 'vitest';
import type { ReviewPriorityReason } from '@servigov/contracts';
import { reviewPriority, sortReviewQueue, BIG_DIFFERENCE } from '../../src/domain/queue';
import { evaluation } from './fixtures';

const calm = evaluation({ confianza: 0.9, banderas: [] });

describe('prioridad de la bandeja', () => {
  it('detecta cada motivo en el orden de las specs', () => {
    expect(reviewPriority({ evaluacion: calm, previousTotals: [], certificateRequested: false })).toEqual([]);
    expect(
      reviewPriority({
        evaluacion: evaluation({ confianza: 0.4, banderas: ['posible_info_incorrecta'], total: 90 }),
        previousTotals: [60],
        certificateRequested: true,
      }),
    ).toEqual(['baja_confianza', 'posible_info_incorrecta', 'diferencia_con_previos', 'solicitud_certificado']);
    expect(reviewPriority({ evaluacion: evaluation({ confianza: 0.9, banderas: ['baja_confianza'] }), previousTotals: [], certificateRequested: false })).toEqual(['baja_confianza']);
    expect(
      reviewPriority({ evaluacion: evaluation({ ...calm, total: 70 }), previousTotals: [70 + BIG_DIFFERENCE - 1], certificateRequested: false }),
    ).toEqual([]);
  });

  it('sin propuesta o con intento de manipulación va primero (baja confianza)', () => {
    expect(reviewPriority({ evaluacion: null, previousTotals: [50], certificateRequested: false })).toEqual(['baja_confianza']);
    expect(
      reviewPriority({ evaluacion: calm, previousTotals: [], certificateRequested: false, systemFlags: ['intento_manipulacion'] }),
    ).toEqual(['baja_confianza']);
    expect(reviewPriority({ evaluacion: evaluation({ ...calm, banderas: ['intento_manipulacion'] }), previousTotals: [], certificateRequested: false })).toEqual([
      'baja_confianza',
    ]);
  });

  it('ordena: baja confianza, info incorrecta, diferencia, certificado, resto; empate = más antiguo primero', () => {
    const item = (id: string, prioridad: ReviewPriorityReason[], creadoEn: string) => ({ id, prioridad, creadoEn });
    const sorted = sortReviewQueue([
      item('resto', [], '2026-12-01T00:00:00Z'),
      item('cert', ['solicitud_certificado'], '2026-12-02T00:00:00Z'),
      item('dif', ['diferencia_con_previos', 'solicitud_certificado'], '2026-12-03T00:00:00Z'),
      item('info-nuevo', ['posible_info_incorrecta'], '2026-12-05T00:00:00Z'),
      item('info-viejo', ['posible_info_incorrecta'], '2026-12-04T00:00:00Z'),
      item('baja', ['baja_confianza'], '2026-12-06T00:00:00Z'),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(['baja', 'info-viejo', 'info-nuevo', 'dif', 'cert', 'resto']);
  });
});
