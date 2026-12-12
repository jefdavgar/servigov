import type Anthropic from '@anthropic-ai/sdk';
import type { EvaluationInput, EvaluationOutcome, Evaluator } from '@servigov/contracts';
import { getCaseContent, RUBRICA, type Rubric } from '../content';
import { assertRubricVersion, checkEvaluation, invalidResult, validResult } from '../evaluation-core';
import {
  EVALUATOR_SCHEMA,
  evaluatorRetryPrompt,
  evaluatorSystemPrompt,
  evaluatorUserPrompt,
} from '../prompts/evaluador';
import { renderTranscript } from '../rules';
import { callClaudeJson, ClaudeRefusalError, type ClaudeClient } from './claude';

/** Intentos totales: el primero y un reintento con los errores de validación. */
export const EVALUATOR_ATTEMPTS = 2;

/**
 * Evaluador con Claude (modelo capaz). Responde solo el JSON de specs §7; se valida con
 * `AiEvaluation` y `findMissingEvidence`. Si falla: un reintento y luego `evaluacion_invalida`
 * sin nota. Los errores de red o de la API se propagan (la API decide si reintenta más tarde).
 */
export class ClaudeEvaluator implements Evaluator {
  constructor(
    private readonly client: ClaudeClient,
    private readonly model: string,
    private readonly rubrica: Rubric = RUBRICA,
  ) {}

  async evaluate(input: EvaluationInput): Promise<EvaluationOutcome> {
    assertRubricVersion(input, this.rubrica);
    const system = evaluatorSystemPrompt(this.rubrica);
    const datos = getCaseContent(input.caso.id)?.datosCorrectos ?? [];
    const messages: Anthropic.MessageParam[] = [
      { role: 'user', content: evaluatorUserPrompt(input.caso, datos, renderTranscript(input.transcripcion)) },
    ];
    const motivos: string[] = [];

    for (let intento = 1; intento <= EVALUATOR_ATTEMPTS; intento++) {
      let raw: string;
      try {
        raw = await callClaudeJson(this.client, {
          model: this.model,
          system,
          messages,
          schema: EVALUATOR_SCHEMA,
          maxTokens: 16000,
          effort: 'high',
        });
      } catch (e) {
        if (!(e instanceof ClaudeRefusalError)) throw e;
        motivos.push(`intento ${intento}: rechazo_modelo`);
        continue;
      }
      const check = checkEvaluation(raw, input.transcripcion, this.rubrica);
      if (check.ok) return validResult(check.evaluacion, this.model, this.rubrica);
      motivos.push(...check.errores.map((e) => `intento ${intento}: ${e}`));
      messages.push(
        { role: 'assistant', content: raw || '{}' },
        { role: 'user', content: evaluatorRetryPrompt(check.errores) },
      );
    }
    return invalidResult(input, motivos, EVALUATOR_ATTEMPTS, this.model, this.rubrica);
  }
}
