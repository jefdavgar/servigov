import type { Case, CitizenReply, CitizenSimulator, CitizenTurnInput } from '@servigov/contracts';
import { z } from 'zod';
import { citizenName, getCaseContent } from '../content';
import { CITIZEN_SCHEMA, CITIZEN_START, citizenSystemPrompt } from '../prompts/ciudadano';
import { citizenIntro, ensureAiDisclosure, extractJson, looksLikeGrade, NO_GRADE_CITIZEN } from '../rules';
import { callClaudeJson, toClaudeMessages, type ClaudeClient } from './claude';

const CitizenOutput = z.object({
  texto: z.string().trim().min(1),
  emocion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  terminado: z.boolean(),
});

/** Tope de turnos del ciudadano: después cierra aunque el modelo no lo haga. */
export const MAX_CITIZEN_TURNS = 12;

/** Ciudadano simulado con Claude (modelo rápido), guiado por el guion del caso si existe. */
export class ClaudeCitizen implements CitizenSimulator {
  constructor(
    private readonly client: ClaudeClient,
    private readonly model: string,
  ) {}

  open(caso: Case): Promise<CitizenReply> {
    return this.reply({ caso, historial: [] });
  }

  async reply({ caso, historial }: CitizenTurnInput): Promise<CitizenReply> {
    const contenido = getCaseContent(caso.id);
    const raw = await callClaudeJson(this.client, {
      model: this.model,
      system: citizenSystemPrompt(caso, contenido),
      messages: toClaudeMessages(historial, 'ciudadano', CITIZEN_START),
      schema: CITIZEN_SCHEMA,
      maxTokens: 2000,
      effort: 'low',
    });
    let out: z.infer<typeof CitizenOutput>;
    try {
      out = CitizenOutput.parse(extractJson(raw));
    } catch {
      out = { texto: raw || '¿Perdón? No le entendí.', emocion: 2, terminado: false };
    }
    let texto = looksLikeGrade(out.texto) ? NO_GRADE_CITIZEN : out.texto;
    const dichas = historial.filter((m) => m.role === 'ciudadano').length;
    if (dichas === 0) texto = ensureAiDisclosure(texto, citizenIntro(citizenName(caso)));
    return {
      mensaje: { role: 'ciudadano', isAi: true, texto },
      emocion: out.emocion,
      terminado: out.terminado || dichas + 1 >= MAX_CITIZEN_TURNS,
    };
  }
}
