import type { Lesson, TutorAgent, TutorReply, TutorTurnInput } from '@servigov/contracts';
import { NO_GRADE_TUTOR, tutorIntro } from '../rules';

/*
 * Sofía simulada: determinista y sin red. Saluda presentándose como Sofía, su tutora, guía con
 * preguntas fijas, revisa preguntas de quiz si la lección trae la respuesta y nunca da notas.
 */

const PASOS = [
  'Gracias por contarlo. ¿Qué le dirías primero a la persona para que se sienta escuchada?',
  'Muy bien. Ahora intenta explicarlo en pasos cortos y sin siglas.',
  'Eso es. Para cerrar, ¿cómo confirmarías que no le quedaron dudas?',
  'Buen trabajo en esta clase. Cuando quieras, pasa a la práctica con un ciudadano simulado.',
];

const CANAL = { presencial: 'presencial', telefonico: 'telefónico', virtual: 'virtual' } as const;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

const PIDE_NOTA = /\b(nota|calificaci[oó]n|puntaje|cu[aá]nto (saqu[eé]|me (da|das|pone|pones)))\b/i;

/** Busca la respuesta esperada de una pregunta en `contenido.preguntas` (forma libre). */
const expectedAnswer = (leccion: Lesson, preguntaId: string): string | undefined => {
  const preguntas = leccion.contenido['preguntas'];
  if (!Array.isArray(preguntas)) return undefined;
  const p = preguntas.find((q): q is Record<string, unknown> => !!q && typeof q === 'object' && q.id === preguntaId);
  if (!p) return undefined;
  const correcta = p['correcta'] ?? p['respuesta'];
  if (typeof correcta === 'string') return correcta;
  if (typeof correcta === 'number' && Array.isArray(p['opciones'])) {
    const op = p['opciones'][correcta];
    return typeof op === 'string' ? op : String(correcta);
  }
  return undefined;
};

const turnosParaCompletar = (leccion: Lesson): number => {
  const n = leccion.contenido['turnosParaCompletar'];
  return typeof n === 'number' && n > 0 ? n : 3;
};

const sofia = (texto: string, correcta: boolean | null, leccionCompletada: boolean): TutorReply => ({
  mensaje: { role: 'sofia', isAi: true, texto },
  correcta,
  leccionCompletada,
});

export class MockTutor implements TutorAgent {
  async greet(input: Omit<TutorTurnInput, 'historial' | 'preguntaId'>): Promise<TutorReply> {
    const { learner, leccion } = input;
    return sofia(
      `${tutorIntro(learner.nombre)} Hoy trabajamos «${leccion.titulo}». Cuéntame cómo atiendes a una persona en tu canal ${CANAL[learner.canal]}.`,
      null,
      false,
    );
  }

  async reply(input: TutorTurnInput): Promise<TutorReply> {
    const { leccion, historial, preguntaId } = input;
    const delServidor = historial.filter((m) => m.role === 'servidor');
    const ultimo = delServidor.at(-1)?.texto ?? '';
    const completada = delServidor.length >= turnosParaCompletar(leccion);

    if (PIDE_NOTA.test(ultimo)) return sofia(NO_GRADE_TUTOR, null, false);

    if (preguntaId) {
      const esperada = expectedAnswer(leccion, preguntaId);
      if (esperada !== undefined) {
        const ok = norm(ultimo).includes(norm(esperada));
        return sofia(
          ok
            ? '¡Eso es! Vas por buen camino. Sigamos.'
            : `Casi. Fíjate en esto: «${esperada}». ¿Lo intentamos de nuevo con tus palabras?`,
          ok,
          completada,
        );
      }
    }
    const paso = PASOS[Math.min(delServidor.length - 1, PASOS.length - 1)] ?? PASOS[0]!;
    return sofia(completada ? PASOS[PASOS.length - 1]! : paso, null, completada);
  }
}
