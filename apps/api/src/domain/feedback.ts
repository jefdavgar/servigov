import { isHumanValidated, type AiEvaluation, type Attempt, type FeedbackResponse, type HumanReview, type PersonRef } from '@servigov/contracts';

/**
 * Devolución al servidor: la propuesta de la IA siempre va como propuesta; la revisión
 * (nota final, motivo del cambio y quién validó) solo aparece si una persona validó.
 */
export function buildFeedback(input: {
  attempt: Attempt;
  propuesta: AiEvaluation | null;
  revision: HumanReview | null;
  mentor: PersonRef | null;
}): FeedbackResponse {
  const validated = isHumanValidated(input.attempt.estado) && input.revision !== null;
  return {
    attempt: input.attempt,
    propuesta: input.propuesta,
    revision: validated ? input.revision : null,
    validadoPor: validated ? input.mentor : null,
  };
}
