import { LOW_CONFIDENCE_THRESHOLD, ReviewPriorityReason, type AiEvaluation } from '@servigov/contracts';

/** Diferencia (puntos) con el promedio de intentos previos que sube un intento en la bandeja. */
export const BIG_DIFFERENCE = 20;

export function reviewPriority(input: {
  evaluacion: AiEvaluation;
  /** Notas de intentos anteriores de la persona (final si fue validada; si no, la de la IA). */
  previousTotals: readonly number[];
  certificateRequested: boolean;
}): ReviewPriorityReason[] {
  const { evaluacion: e, previousTotals, certificateRequested } = input;
  const out: ReviewPriorityReason[] = [];
  if (e.confianza < LOW_CONFIDENCE_THRESHOLD || e.banderas.includes('baja_confianza')) out.push('baja_confianza');
  if (e.banderas.includes('posible_info_incorrecta')) out.push('posible_info_incorrecta');
  if (previousTotals.length > 0) {
    const avg = previousTotals.reduce((a, b) => a + b, 0) / previousTotals.length;
    if (Math.abs(e.total - avg) >= BIG_DIFFERENCE) out.push('diferencia_con_previos');
  }
  if (certificateRequested) out.push('solicitud_certificado');
  return out;
}

const ORDER = ReviewPriorityReason.options;
const rank = (reasons: readonly ReviewPriorityReason[]) =>
  reasons.length === 0 ? ORDER.length : Math.min(...reasons.map((r) => ORDER.indexOf(r)));

/** Orden de specs §3 regla 3; a igual prioridad, el más antiguo primero. */
export function sortReviewQueue<T extends { prioridad: readonly ReviewPriorityReason[]; creadoEn: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => rank(a.prioridad) - rank(b.prioridad) || a.creadoEn.localeCompare(b.creadoEn));
}
