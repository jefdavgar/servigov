import { REPASO_DIAS, type Lesson } from '@servigov/contracts';
import { fechaBogota, inicioDiaBogota, sumarDiasHabiles } from './calendario';
import { questions } from './lesson';

/*
 * Repasos espaciados: a los 3, 10 y 30 días hábiles de lograr una unidad. Preguntas del quiz de
 * la unidad (o, si no tiene quiz, de las pausas del video). Califica el servidor; el navegador
 * nunca recibe la respuesta correcta antes de contestar.
 */

export const MAX_PREGUNTAS_REPASO = 5;

export interface PreguntaRepaso {
  id: string;
  enunciado: string;
  opciones: string[];
  correcta: number;
}

/** Fecha (inicio del día de Bogotá) de cada ronda, en el orden de `REPASO_DIAS`. */
export const fechasRepaso = (logradaEn: Date, festivos: ReadonlySet<string>): Date[] =>
  REPASO_DIAS.map((n) => inicioDiaBogota(sumarDiasHabiles(fechaBogota(logradaEn), n, festivos)));

function aPregunta(q: Record<string, unknown> & { id: string }): PreguntaRepaso | null {
  const opciones = Array.isArray(q['opciones']) ? (q['opciones'] as unknown[]).map(String).filter((o) => o.length > 0) : [];
  const enunciado = [q['enunciado'], q['texto'], q['pregunta']].find((x): x is string => typeof x === 'string' && x.length > 0);
  const c = q['correcta'] ?? q['respuesta'];
  const correcta = typeof c === 'number' ? c : typeof c === 'string' ? opciones.indexOf(c) : -1;
  if (!enunciado || opciones.length < 2 || opciones.length > 5 || correcta < 0 || correcta >= opciones.length) return null;
  return { id: q.id, enunciado, opciones, correcta };
}

export function preguntasDeRepaso(lecciones: readonly Lesson[]): PreguntaRepaso[] {
  const quiz = lecciones.filter((l) => l.tipo === 'quiz');
  const fuente = quiz.some((l) => questions(l).length > 0) ? quiz : lecciones.filter((l) => l.tipo === 'video');
  return fuente
    .flatMap(questions)
    .map(aPregunta)
    .filter((p): p is PreguntaRepaso => p !== null)
    .slice(0, MAX_PREGUNTAS_REPASO);
}

/** Sesiones cortas: ~30 s por pregunta, entre 1 y 3 minutos. */
export const duracionRepaso = (preguntas: number): number => Math.min(3, Math.max(1, Math.ceil(preguntas / 2)));

export function calificarRepaso(preguntas: readonly PreguntaRepaso[], respuestas: readonly { preguntaId: string; opcion: number }[]) {
  const dadas = new Map(respuestas.map((r) => [r.preguntaId, r.opcion]));
  return {
    aciertos: preguntas.filter((p) => dadas.get(p.id) === p.correcta).length,
    total: preguntas.length,
    correctas: preguntas.map((p) => ({ preguntaId: p.id, opcion: p.correcta })),
  };
}
