import Anthropic from '@anthropic-ai/sdk';
import type { ChatMessage, ChatRole } from '@servigov/contracts';

/*
 * Acceso a Claude con el SDK oficial. Las clases reales reciben un `ClaudeClient`
 * (el SDK o un doble en pruebas), así las pruebas no tocan la red.
 */

export interface ClaudeClient {
  messages: {
    create(body: Anthropic.MessageCreateParamsNonStreaming): PromiseLike<Anthropic.Message>;
  };
}

export const createClaudeClient = (apiKey: string): ClaudeClient => new Anthropic({ apiKey });

/** El modelo se negó a responder (`stop_reason: "refusal"`). */
export class ClaudeRefusalError extends Error {
  constructor(readonly categoria: string | null) {
    super(`Claude se negó a responder${categoria ? ` (${categoria})` : ''}`);
    this.name = 'ClaudeRefusalError';
  }
}

export interface JsonCall {
  model: string;
  system: string;
  messages: Anthropic.MessageParam[];
  schema: Record<string, unknown>;
  maxTokens: number;
  effort: 'low' | 'medium' | 'high';
}

/** Llama a Claude pidiendo JSON con `output_config.format` y devuelve el texto de la respuesta. */
export const callClaudeJson = async (client: ClaudeClient, call: JsonCall): Promise<string> => {
  const res = await client.messages.create({
    model: call.model,
    max_tokens: call.maxTokens,
    system: call.system,
    messages: call.messages,
    output_config: { effort: call.effort, format: { type: 'json_schema', schema: call.schema } },
  });
  if (res.stop_reason === 'refusal') throw new ClaudeRefusalError(res.stop_details?.category ?? null);
  return res.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
};

/**
 * Historial del chat → mensajes de la API. El agente (`sofia` o `ciudadano`) es `assistant`;
 * el servidor es `user`. Mentora y sistema no entran (no son parte del diálogo con el agente).
 * Si el historial no empieza por el usuario, se antepone `inicio`.
 */
export const toClaudeMessages = (
  historial: readonly ChatMessage[],
  agente: Extract<ChatRole, 'sofia' | 'ciudadano'>,
  inicio: string,
): Anthropic.MessageParam[] => {
  const msgs: Anthropic.MessageParam[] = historial
    .filter((m) => m.role === agente || m.role === 'servidor')
    .map((m) => ({ role: m.role === agente ? 'assistant' : 'user', content: m.texto }));
  if (msgs[0]?.role !== 'user') msgs.unshift({ role: 'user', content: inicio });
  // La API no acepta terminar en `assistant` (sería prefill): se pide el siguiente turno.
  if (msgs.at(-1)?.role === 'assistant') msgs.push({ role: 'user', content: '(Continúa.)' });
  return msgs;
};
