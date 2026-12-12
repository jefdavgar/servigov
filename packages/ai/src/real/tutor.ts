import type { TutorAgent, TutorReply, TutorTurnInput } from '@servigov/contracts';
import { z } from 'zod';
import { SOFIA_SCHEMA, SOFIA_START, sofiaQuestionHint, sofiaSystemPrompt } from '../prompts/sofia';
import { extractJson, looksLikeGrade, NO_GRADE_TUTOR, tutorIntro, withoutAiMention } from '../rules';
import { callClaudeJson, toClaudeMessages, type ClaudeClient } from './claude';

const SofiaOutput = z.object({
  texto: z.string().trim().min(1),
  correcta: z.enum(['si', 'no', 'no_aplica']),
  leccionCompletada: z.boolean(),
});

/** Sofía con Claude (modelo rápido). Reglas de IA y de «sin notas» se garantizan en código. */
export class ClaudeTutor implements TutorAgent {
  constructor(
    private readonly client: ClaudeClient,
    private readonly model: string,
  ) {}

  greet(input: Omit<TutorTurnInput, 'historial' | 'preguntaId'>): Promise<TutorReply> {
    return this.reply({ ...input, historial: [] });
  }

  async reply(input: TutorTurnInput): Promise<TutorReply> {
    const { learner, leccion, historial, preguntaId } = input;
    const messages = toClaudeMessages(historial, 'sofia', SOFIA_START);
    if (preguntaId) messages.push({ role: 'user', content: sofiaQuestionHint(preguntaId) });
    const raw = await callClaudeJson(this.client, {
      model: this.model,
      system: sofiaSystemPrompt(learner, leccion),
      messages,
      schema: SOFIA_SCHEMA,
      maxTokens: 2000,
      effort: 'low',
    });
    let out: z.infer<typeof SofiaOutput>;
    try {
      out = SofiaOutput.parse(extractJson(raw));
    } catch {
      // Salida no estructurada: se usa como texto libre, sin calificar.
      out = { texto: raw || '¿Me lo cuentas de nuevo con otras palabras?', correcta: 'no_aplica', leccionCompletada: false };
    }
    let texto = looksLikeGrade(out.texto) ? NO_GRADE_TUTOR : out.texto;
    const primerTurno = !historial.some((m) => m.role === 'sofia');
    texto = withoutAiMention(texto, primerTurno ? tutorIntro(learner.nombre) : 'Sigamos.');
    return {
      mensaje: { role: 'sofia', isAi: true, texto },
      correcta: out.correcta === 'no_aplica' ? null : out.correcta === 'si',
      leccionCompletada: out.leccionCompletada,
    };
  }
}
