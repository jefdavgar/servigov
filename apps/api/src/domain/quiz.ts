import type { Lesson } from '@servigov/contracts';
import { questions } from './lesson';

/*
 * Quiz del programa: el porcentaje que cuenta para «unidad lograda» es el de primeros intentos
 * (la lección se completa igual cuando cada pregunta se respondió bien alguna vez). El fallo se
 * guarda en el mismo `respuestas` del avance con la llave `fallo:<preguntaId>`.
 */

const FALLO = 'fallo:';

/** Llamar después de actualizar `respuestas[preguntaId]`: un fallo antes de acertar queda marcado. */
export function registrarFallo(respuestas: Record<string, boolean>, preguntaId: string, correcta: boolean): void {
  if (!correcta && respuestas[preguntaId] !== true) respuestas[`${FALLO}${preguntaId}`] = true;
}

/** 0-100 de preguntas acertadas al primer intento; null si la lección no tiene preguntas. */
export function porcentajeQuiz(l: Lesson, respuestas: Readonly<Record<string, boolean>>): number | null {
  const qs = questions(l);
  if (qs.length === 0) return null;
  const fallos = qs.filter((q) => respuestas[`${FALLO}${q.id}`] === true).length;
  return Math.floor((100 * (qs.length - fallos)) / qs.length);
}
