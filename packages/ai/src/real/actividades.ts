import type Anthropic from '@anthropic-ai/sdk';
import { ActivityFields, type ActivityProposer, type ActivityProposerInput } from '@servigov/contracts';
import { z } from 'zod';
import { ACTIVITY_SCHEMA, activityRetryPrompt, activitySystemPrompt, activityUserPrompt } from '../prompts/actividades';
import { extractJson } from '../rules';
import { callClaudeJson, ClaudeRefusalError, type ClaudeClient } from './claude';

/** Intentos totales: el primero y un reintento con los errores de validación. */
export const ACTIVITY_ATTEMPTS = 2;

/** Lo que sale de la IA y lo que pidió el enlace → campos del borrador (lo del enlace manda). */
export const mergeActivityInput = (propuesta: Record<string, unknown>, input: ActivityProposerInput) => ({
  ...propuesta,
  ...(input.habilidad ? { habilidad: input.habilidad } : {}),
  ...(input.duracionMin ? { duracionMin: input.duracionMin } : {}),
  fecha: input.fecha ?? null,
  lugar: input.lugar ?? null,
});

/**
 * Propuesta de actividad con Claude (modelo rápido). Se valida con `ActivityFields`; si falla,
 * un reintento con los errores y luego lanza. Errores de red o de la API se propagan: la API
 * deja al enlace armar el borrador a mano.
 */
export class ClaudeActivityProposer implements ActivityProposer {
  constructor(
    private readonly client: ClaudeClient,
    private readonly model: string,
  ) {}

  async propose(input: ActivityProposerInput): Promise<ActivityFields> {
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: activityUserPrompt(input) }];
    const motivos: string[] = [];
    for (let intento = 1; intento <= ACTIVITY_ATTEMPTS; intento++) {
      let raw: string;
      try {
        raw = await callClaudeJson(this.client, {
          model: this.model,
          system: activitySystemPrompt(),
          messages,
          schema: ACTIVITY_SCHEMA,
          maxTokens: 2000,
          effort: 'low',
        });
      } catch (e) {
        if (!(e instanceof ClaudeRefusalError)) throw e;
        motivos.push(`intento ${intento}: rechazo_modelo`);
        continue;
      }
      const check = checkProposal(raw, input);
      if (check.ok) return check.campos;
      motivos.push(...check.errores.map((e) => `intento ${intento}: ${e}`));
      messages.push({ role: 'assistant', content: raw || '{}' }, { role: 'user', content: activityRetryPrompt(check.errores) });
    }
    throw new Error(`La IA no produjo una actividad válida (${motivos.join('; ')})`);
  }
}

type Check = { ok: true; campos: ActivityFields } | { ok: false; errores: string[] };

const checkProposal = (raw: string, input: ActivityProposerInput): Check => {
  let json: unknown;
  try {
    json = extractJson(raw);
  } catch {
    return { ok: false, errores: ['la respuesta no es un objeto JSON'] };
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return { ok: false, errores: ['la respuesta no es un objeto JSON'] };
  const r = ActivityFields.safeParse(mergeActivityInput(json as Record<string, unknown>, input));
  if (r.success) return { ok: true, campos: r.data };
  const flat = z.flattenError(r.error);
  const errores = [
    ...flat.formErrors,
    ...Object.entries(flat.fieldErrors).map(([k, v]) => `${k}: ${(v as string[] | undefined)?.join(', ') ?? 'inválido'}`),
  ];
  return { ok: false, errores: errores.length ? errores : ['campos inválidos'] };
};
