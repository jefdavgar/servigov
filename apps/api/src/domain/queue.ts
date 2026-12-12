import { LOW_CONFIDENCE_THRESHOLD, ReviewPriorityReason, type AiEvaluation, type AiFlag } from '@servigov/contracts';

/** Diferencia (puntos) con el promedio de intentos previos que sube un intento en la bandeja. */
export const BIG_DIFFERENCE = 20;

export function reviewPriority(input: {
  /** null = sin propuesta (evaluacion_invalida). */
  evaluacion: AiEvaluation | null;
  /** Banderas del intento puestas por el sistema. */
  systemFlags?: readonly AiFlag[];
  /** Notas de intentos anteriores de la persona (final si fue validada; si no, la de la IA). */
  previousTotals: readonly number[];
  certificateRequested: boolean;
}): ReviewPriorityReason[] {
  const { evaluacion: e, previousTotals, certificateRequested, systemFlags = [] } = input;
  const flags = new Set<AiFlag>([...(e?.banderas ?? []), ...systemFlags]);
  const out: ReviewPriorityReason[] = [];
  // Sin propuesta o con intento de manipulación, la confianza en la IA es mínima.
  if (!e || e.confianza < LOW_CONFIDENCE_THRESHOLD || ['baja_confianza', 'evaluacion_invalida', 'intento_manipulacion'].some((f) => flags.has(f as AiFlag))) {
    out.push('baja_confianza');
  }
  if (flags.has('posible_info_incorrecta')) out.push('posible_info_incorrecta');
  if (e && previousTotals.length > 0) {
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
