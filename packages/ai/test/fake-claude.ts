import type Anthropic from '@anthropic-ai/sdk';
import type { ClaudeClient } from '../src';

export type FakeReply = string | { refusal: true };

/** Doble del SDK: devuelve las respuestas en orden y guarda cada petición. */
export const fakeClaude = (replies: FakeReply[]) => {
  const calls: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const client: ClaudeClient = {
    messages: {
      async create(body) {
        calls.push(structuredClone(body));
        const r = replies.shift();
        if (r === undefined) throw new Error('fakeClaude: sin más respuestas');
        const refusal = typeof r !== 'string';
        return {
          id: `msg_${calls.length}`,
          type: 'message',
          role: 'assistant',
          model: body.model,
          content: refusal ? [] : [{ type: 'text', text: r, citations: null }],
          stop_reason: refusal ? 'refusal' : 'end_turn',
          stop_details: refusal ? { type: 'refusal', category: null, explanation: null } : null,
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        } as unknown as Anthropic.Message;
      },
    },
  };
  return { client, calls };
};

export const textoDe = (call: Anthropic.MessageCreateParamsNonStreaming): string =>
  JSON.stringify({ system: call.system, messages: call.messages });
