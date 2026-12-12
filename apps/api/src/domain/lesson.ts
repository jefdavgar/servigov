import type { Lesson } from '@servigov/contracts';

/*
 * Lecciones (video con pausas, clase con Sofía, quiz): reglas puras. La API califica las
 * preguntas cerradas; Sofía solo acompaña con el mensaje. Nunca hay nota.
 */

type Question = Record<string, unknown> & { id: string };
const ANSWER_KEYS = ['correcta', 'respuesta'];

/** Preguntas del quiz (`preguntas`) y de las pausas del video (`pausas`). */
export const questions = (l: Lesson): Question[] =>
  ['preguntas', 'pausas'].flatMap((k) => {
    const xs = l.contenido[k];
    return Array.isArray(xs) ? xs.filter((q): q is Question => !!q && typeof q === 'object' && typeof (q as Question).id === 'string') : [];
  });

/** La lección tal como la ve el navegador: sin respuestas correctas. */
export function publicLesson(l: Lesson): Lesson {
  const strip = (xs: unknown) =>
    Array.isArray(xs) ? xs.map((q) => (q && typeof q === 'object' ? Object.fromEntries(Object.entries(q).filter(([k]) => !ANSWER_KEYS.includes(k))) : q)) : xs;
  const contenido = { ...l.contenido };
  for (const k of ['preguntas', 'pausas']) if (k in contenido) contenido[k] = strip(contenido[k]);
  return { ...l, contenido };
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Califica una respuesta. Acepta el índice de la opción («1»), el texto de la opción o, si la
 * pregunta es abierta (`respuesta`), un texto que la contenga. null = la pregunta no existe.
 * `texto` = lo que se guarda en la conversación (la opción si llegó un índice).
 */
export function gradeAnswer(l: Lesson, preguntaId: string, respuesta: string): { correcta: boolean; texto: string } | null {
  const q = questions(l).find((x) => x.id === preguntaId);
  if (!q) return null;
  const opciones = Array.isArray(q['opciones']) ? (q['opciones'] as unknown[]).map(String) : [];
  const r = respuesta.trim();
  const idx = /^\d+$/.test(r) && Number(r) < opciones.length ? Number(r) : opciones.findIndex((o) => norm(o) === norm(r));
  const texto = /^\d+$/.test(r) && idx >= 0 ? opciones[idx]! : r;
  const expected = q['correcta'] ?? q['respuesta'];
  if (typeof expected === 'number') return { correcta: idx === expected, texto };
  if (typeof expected === 'string') {
    const asOption = opciones.findIndex((o) => norm(o) === norm(expected));
    return { correcta: asOption >= 0 && idx >= 0 ? idx === asOption : norm(r).includes(norm(expected)), texto };
  }
  return { correcta: false, texto };
}

/** Quiz y video: completa cuando cada pregunta (o pausa) tuvo una respuesta correcta. Sin preguntas: completa. */
export const lessonCompleted = (l: Lesson, respuestas: Readonly<Record<string, boolean>>): boolean =>
  questions(l).every((q) => respuestas[q.id] === true);
