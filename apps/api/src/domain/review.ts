import { CRITERIA, type AiEvaluation, type HumanReview, type ReviewSubmitRequest, type Role } from '@servigov/contracts';

export class ReviewRuleError extends Error {
  constructor(
    readonly code: 'ajuste_sin_motivo' | 'ajuste_sin_puntajes' | 'confirma_con_ajustes' | 'criterio_repetido',
    message: string,
  ) {
    super(message);
  }
}

/** Solo una mentora de la misma entidad del servidor revisa. */
export const canReview = (reviewer: { rol: Role; entityId: string }, owner: { entityId: string }): boolean =>
  reviewer.rol === 'mentora' && reviewer.entityId === owner.entityId;

export interface BuildReviewInput {
  attemptId: string;
  mentorId: string;
  evaluacion: AiEvaluation;
  /** Salida de `ReviewSubmitRequest` (se revalida aquí: la regla no depende de zod). */
  request: Pick<ReviewSubmitRequest, 'decision'> & {
    ajustes?: { criterio: (typeof CRITERIA)[number]; puntaje: number }[] | undefined;
    motivo?: string | undefined;
    comentario?: string | undefined;
    plan?: HumanReview['plan'] | undefined;
  };
  now: Date;
}

/**
 * Decisión de la mentora (specs §3, regla 2): siempre guarda nota IA y nota mentora por
 * criterio. `confirma` = sin ajustes, total de la IA. `ajusta` = al menos un puntaje y motivo;
 * el total se mueve con la diferencia promedio (los criterios no tocados no lo cambian).
 */
export function buildHumanReview({ attemptId, mentorId, evaluacion, request, now }: BuildReviewInput): HumanReview {
  const ajustes = request.ajustes ?? [];
  const motivo = request.motivo?.trim() || null;
  if (request.decision === 'confirma' && ajustes.length > 0) {
    throw new ReviewRuleError('confirma_con_ajustes', 'Confirmar no lleva ajustes');
  }
  if (request.decision === 'ajusta') {
    if (ajustes.length === 0) throw new ReviewRuleError('ajuste_sin_puntajes', 'Ajustar exige al menos un puntaje');
    if (!motivo) throw new ReviewRuleError('ajuste_sin_motivo', 'Ajustar exige motivo');
  }
  const byCriterion = new Map<string, number>();
  for (const a of ajustes) {
    if (byCriterion.has(a.criterio)) throw new ReviewRuleError('criterio_repetido', `Criterio repetido: ${a.criterio}`);
    byCriterion.set(a.criterio, a.puntaje);
  }
  const puntajesFinales = CRITERIA.map((criterio) => {
    const puntajeIa = evaluacion.criterios.find((c) => c.id === criterio)!.puntaje;
    return { criterio, puntajeIa, puntajeMentora: byCriterion.get(criterio) ?? puntajeIa };
  });
  const delta = puntajesFinales.reduce((s, p) => s + p.puntajeMentora - p.puntajeIa, 0) / CRITERIA.length;
  const totalFinal = Math.min(100, Math.max(0, Math.round(evaluacion.total + delta)));
  return {
    attemptId,
    mentorId,
    decision: request.decision,
    puntajesFinales,
    totalFinal,
    motivo: request.decision === 'ajusta' ? motivo : null,
    comentario: request.comentario?.trim() || null,
    plan: request.plan ?? [],
    revisadoEn: now.toISOString(),
  };
}
