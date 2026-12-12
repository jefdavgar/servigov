import { canTransition, type AttemptState } from '@servigov/contracts';

export class IllegalTransitionError extends Error {
  constructor(
    readonly from: AttemptState,
    readonly to: AttemptState,
  ) {
    super(`Transición ilegal: ${from} → ${to}`);
  }
}

/** Devuelve `to` si la transición es legal; si no, lanza. Ninguna salta la revisión humana. */
export function nextState(from: AttemptState, to: AttemptState): AttemptState {
  if (!canTransition(from, to)) throw new IllegalTransitionError(from, to);
  return to;
}
