import { z } from 'zod';

/**
 * Estados de un intento (specs §3):
 * en curso → propuesta IA → en revisión → validado (confirmado o ajustado) → certificado emitido.
 */
export const AttemptState = z.enum([
  'en_curso',
  'propuesta_ia',
  'en_revision',
  'validado',
  'certificado_emitido',
]);
export type AttemptState = z.infer<typeof AttemptState>;

/** Decisión de la mentora sobre la propuesta de la IA. */
export const ReviewDecision = z.enum(['confirma', 'ajusta']);
export type ReviewDecision = z.infer<typeof ReviewDecision>;

/** Transiciones permitidas. Ninguna salta la revisión humana. */
export const ATTEMPT_TRANSITIONS: Readonly<Record<AttemptState, readonly AttemptState[]>> = {
  en_curso: ['propuesta_ia'],
  propuesta_ia: ['en_revision'],
  en_revision: ['validado'],
  validado: ['certificado_emitido'],
  certificado_emitido: [],
};

export const canTransition = (from: AttemptState, to: AttemptState): boolean =>
  ATTEMPT_TRANSITIONS[from].includes(to);

/** Una nota solo cuenta (y se muestra como definitiva) si una persona la validó. */
export const isHumanValidated = (state: AttemptState): boolean =>
  state === 'validado' || state === 'certificado_emitido';
