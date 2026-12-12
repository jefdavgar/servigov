import { AiEvaluation, findMissingEvidence, type ChatMessage, type ChatRole } from '@servigov/contracts';

export type EvaluationCheck =
  | { ok: true; evaluacion: AiEvaluation }
  | { ok: false; motivo: 'esquema_invalido'; detalle: string[] }
  | { ok: false; motivo: 'evidencia_no_encontrada'; detalle: string[] };

/** Misma normalización que `findMissingEvidence` (espacios y mayúsculas). */
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

export const transcriptText = (messages: readonly ChatMessage[], roles?: readonly ChatRole[]): string =>
  messages
    .filter((m) => !roles || roles.includes(m.role))
    .map((m) => m.texto)
    .join('\n');

/**
 * Valida la salida del evaluador ANTES de guardar (la API no confía en `packages/ai`):
 * 1. esquema `AiEvaluation` estricto;
 * 2. la evidencia de cada criterio es literal y sale de lo que dijo el servidor;
 * 3. la frase de cada momento es literal de la conversación.
 * Si falla, no hay propuesta: nunca se inventa una nota.
 */
export function validateEvaluation(raw: unknown, transcript: readonly ChatMessage[]): EvaluationCheck {
  const parsed = AiEvaluation.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      motivo: 'esquema_invalido',
      detalle: parsed.error.issues.map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`),
    };
  }
  const evaluacion = parsed.data;
  const missing: string[] = findMissingEvidence(evaluacion, transcriptText(transcript, ['servidor']));
  const all = norm(transcriptText(transcript));
  evaluacion.momentos.forEach((m, i) => {
    if (!all.includes(norm(m.frase))) missing.push(`momentos.${i}`);
  });
  if (missing.length) return { ok: false, motivo: 'evidencia_no_encontrada', detalle: missing };
  return { ok: true, evaluacion };
}
