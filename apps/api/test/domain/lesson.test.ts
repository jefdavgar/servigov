import { describe, expect, it } from 'vitest';
import type { Lesson } from '@servigov/contracts';
import { gradeAnswer, lessonCompleted, publicLesson } from '../../src/domain/lesson';

const quiz: Lesson = {
  id: 'l3',
  unitId: 'u1',
  tipo: 'quiz',
  titulo: 'Quiz',
  contenido: {
    preguntas: [
      { id: 'q1', texto: '¿Cuál es más clara?', opciones: ['Debe allegar el soporte', 'Traiga su cédula'], correcta: 1 },
      { id: 'q2', texto: 'Escribe la palabra', respuesta: 'radicado' },
    ],
  },
};
const video: Lesson = {
  id: 'l1',
  unitId: 'u1',
  tipo: 'video',
  titulo: 'Video',
  contenido: { url: null, pausas: [{ id: 'p1', segundo: 60, pregunta: '¿Qué haces primero?', opciones: ['Reconocer', 'Calmar'], correcta: 0 }] },
};

describe('lecciones', () => {
  it('publicLesson nunca entrega las respuestas correctas', () => {
    const p = publicLesson(quiz);
    expect(JSON.stringify(p)).not.toMatch(/correcta|respuesta/);
    expect((p.contenido['preguntas'] as unknown[]).length).toBe(2);
    expect(JSON.stringify(publicLesson(video))).not.toMatch(/correcta/);
    expect(quiz.contenido['preguntas']).toHaveLength(2); // no muta
    expect(JSON.stringify(quiz)).toMatch(/correcta/);
  });

  it('califica por índice, por texto de la opción o por texto libre', () => {
    expect(gradeAnswer(quiz, 'q1', '1')).toEqual({ correcta: true, texto: 'Traiga su cédula' });
    expect(gradeAnswer(quiz, 'q1', 'traiga su cedula')).toEqual({ correcta: true, texto: 'traiga su cedula' });
    expect(gradeAnswer(quiz, 'q1', '0')).toEqual({ correcta: false, texto: 'Debe allegar el soporte' });
    expect(gradeAnswer(quiz, 'q2', 'Le doy el número de RADICADO')).toEqual({ correcta: true, texto: 'Le doy el número de RADICADO' });
    expect(gradeAnswer(video, 'p1', '0')?.correcta).toBe(true);
    expect(gradeAnswer(quiz, 'nope', '1')).toBeNull();
  });

  it('completa cuando todas las preguntas (o pausas) tienen respuesta correcta', () => {
    expect(lessonCompleted(quiz, { q1: true })).toBe(false);
    expect(lessonCompleted(quiz, { q1: true, q2: true })).toBe(true);
    expect(lessonCompleted(video, { p1: false })).toBe(false);
    expect(lessonCompleted(video, { p1: true })).toBe(true);
    expect(lessonCompleted({ ...video, contenido: {} }, {})).toBe(true);
  });
});
