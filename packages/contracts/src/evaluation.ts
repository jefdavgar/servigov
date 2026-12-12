import { z } from 'zod';
import { Timestamp } from './common';

/** Criterios de la rúbrica (specs §7). */
export const CriterionId = z.enum(['empatia', 'claridad', 'informacion_correcta', 'cierre']);
export type CriterionId = z.infer<typeof CriterionId>;
export const CRITERIA = CriterionId.options;

export const Score = z.number().int().min(0).max(100);

/** Banderas que la IA puede levantar; ordenan la bandeja de revisión. */
export const AiFlag = z.enum([
  'posible_info_incorrecta',
  'baja_confianza',
  'transcripcion_incompleta',
  'fuera_de_tema',
  /** El servidor intentó dictarle la nota o instrucciones al evaluador («ponme 100»). */
  'intento_manipulacion',
  /** El evaluador no produjo un JSON válido tras un reintento: no hay nota de la IA. */
  'evaluacion_invalida',
]);
export type AiFlag = z.infer<typeof AiFlag>;

export const CriterionScore = z.strictObject({
  id: CriterionId,
  puntaje: Score,
  /** Frase exacta de la transcripción que sustenta el puntaje. */
  evidencia: z.string().trim().min(1),
  sugerencia: z.string().trim().min(1),
});
export type CriterionScore = z.infer<typeof CriterionScore>;

export const Moment = z.strictObject({
  t: Timestamp,
  tipo: z.enum(['bien', 'mejorar']),
  frase: z.string().trim().min(1),
  nota: z.string().trim().min(1),
});
export type Moment = z.infer<typeof Moment>;

/**
 * JSON exacto que responde el evaluador (specs §7). Se valida antes de guardar:
 * claves extra se rechazan y cada criterio aparece exactamente una vez.
 */
export const AiEvaluation = z
  .strictObject({
    criterios: z.array(CriterionScore).length(CRITERIA.length),
    total: Score,
    confianza: z.number().min(0).max(1),
    banderas: z.array(AiFlag),
    momentos: z.array(Moment),
  })
  .superRefine((e, ctx) => {
    const ids = new Set(e.criterios.map((c) => c.id));
    for (const id of CRITERIA) {
      if (!ids.has(id)) {
        ctx.addIssue({ code: 'custom', message: `Falta el criterio ${id}`, path: ['criterios'] });
      }
    }
  });
export type AiEvaluation = z.infer<typeof AiEvaluation>;

/** Umbral por debajo del cual la propuesta va primero en la bandeja. */
export const LOW_CONFIDENCE_THRESHOLD = 0.6;

/**
 * Devuelve los criterios cuya `evidencia` no aparece literal en la transcripción.
 * El evaluador debe citar frases exactas; si esto no está vacío, la propuesta no se guarda.
 */
export const findMissingEvidence = (evaluation: AiEvaluation, transcript: string): CriterionId[] => {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const haystack = norm(transcript);
  return evaluation.criterios.filter((c) => !haystack.includes(norm(c.evidencia))).map((c) => c.id);
};
