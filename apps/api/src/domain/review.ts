import { CRITERIA, type AiEvaluation, type HumanReview, type ReviewSubmitRequest, type Role } from '@servigov/contracts';

export class ReviewRuleError extends Error {
  constructor(
    readonly code:
      | 'ajuste_sin_motivo'
      | 'ajuste_sin_puntajes'
      | 'confirma_con_ajustes'
      | 'criterio_repetido'
      | 'sin_propuesta'
      | 'ajuste_incompleto',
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
  /** null = la IA no dejó propuesta válida: la mentora puntúa los cuatro criterios. */
  evaluacion: AiEvaluation | null;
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
 * Sin propuesta (evaluacion_invalida): solo `ajusta`, con los cuatro criterios; nota IA null.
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
  if (!evaluacion) {
    if (request.decision === 'confirma') throw new ReviewRuleError('sin_propuesta', 'No hay propuesta de la IA que confirmar');
    if (CRITERIA.some((c) => !byCriterion.has(c))) {
      throw new ReviewRuleError('ajuste_incompleto', 'Sin propuesta de la IA hay que puntuar todos los criterios');
    }
  }
  const puntajesFinales = CRITERIA.map((criterio) => {
    const puntajeIa = evaluacion ? evaluacion.criterios.find((c) => c.id === criterio)!.puntaje : null;
    return { criterio, puntajeIa, puntajeMentora: byCriterion.get(criterio) ?? puntajeIa! };
  });
  const totalFinal = evaluacion
    ? Math.round(evaluacion.total + puntajesFinales.reduce((s, p) => s + p.puntajeMentora - p.puntajeIa!, 0) / CRITERIA.length)
    : Math.round(puntajesFinales.reduce((s, p) => s + p.puntajeMentora, 0) / CRITERIA.length);
  return {
    attemptId,
    mentorId,
    decision: request.decision,
    puntajesFinales,
    totalFinal: Math.min(100, Math.max(0, totalFinal)),
    motivo: request.decision === 'ajusta' ? motivo : null,
    comentario: request.comentario?.trim() || null,
    plan: request.plan ?? [],
    revisadoEn: now.toISOString(),
  };
}
