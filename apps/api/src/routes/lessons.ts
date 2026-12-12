import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  endpoints,
  LessonAnswerRequest,
  LessonOpenRequest,
  type ChatMessage,
  type ChatRole,
  type Lesson,
  type LessonAnswerResponse,
  type LessonOpenResponse,
  type LessonResponse,
  type User,
} from '@servigov/contracts';
import type { StoredEvent } from '../domain/analytics';
import { chatMessage } from '../domain/chat';
import { gradeAnswer, lessonCompleted, publicLesson, questions } from '../domain/lesson';
import { registrarFallo } from '../domain/quiz';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { copyToAnalytics, recordEvent } from '../services/eventos';
import { alCompletarLeccion } from '../services/programa';
import { conVoz } from '../services/voz-respuesta';

/** Tope de mensajes por lección (la clase con Sofía es corta). */
export const MAX_LESSON_MESSAGES = 60;

/** Lecciones: video con pausas, clase con Sofía y quiz en el chat. Nunca hay nota. */
export async function lessonRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos, ai } = deps;
  const msg = (start: string, role: ChatRole, texto: string): ChatMessage => chatMessage({ id: randomUUID(), start, now: deps.now(), role, texto });

  /** Lección de la ruta activa del servidor (si no, 404: no se revela). */
  async function lessonInRoute(user: User, id: string): Promise<{ lesson: Lesson; routeId: string }> {
    const active = await repos.activeEnrollment(user.id);
    const content = active ? await repos.routeContent(active.route.id) : [];
    const lesson = content.flatMap((u) => u.lecciones).find((l) => l.id === id);
    if (!lesson || !active) throw new HttpError(404, 'leccion_no_encontrada', 'Esa lección no está en tu ruta');
    return { lesson, routeId: active.route.id };
  }

  app.get(endpoints.getLesson.path, { preHandler: requireRole() }, async (req): Promise<LessonResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    if (user.rol !== 'servidor') {
      // Mentora, admin y contenido pueden ver la lección (sin respuestas) para acompañar.
      const lesson = await repos.getLesson(id).catch(() => null);
      if (!lesson) throw new HttpError(404, 'leccion_no_encontrada', 'No encontramos esa lección');
      return { leccion: publicLesson(lesson) };
    }
    const { lesson } = await lessonInRoute(user, id);
    const p = await repos.getLessonProgress(user.id, id);
    return { leccion: publicLesson(lesson), progreso: { completada: Boolean(p?.completadaEn), mensajes: p?.transcripcion ?? [] } };
  });

  /**
   * Clase en vivo: lo que dice Sofía al empezar, con su voz si el modo es `voz`. Sin avance es el
   * guion de apertura de la lección (lo mismo que muestra la pantalla); al retomar, su último
   * mensaje. No guarda nada: el avance solo cambia al responder.
   */
  app.post(endpoints.lessonOpen.path, { preHandler: requireRole('servidor') }, async (req): Promise<LessonOpenResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const { modo } = parseInput(LessonOpenRequest, req.body ?? {});
    const { lesson } = await lessonInRoute(user, id);
    if (lesson.tipo !== 'clase') throw new HttpError(400, 'no_es_clase', 'Solo la clase con Sofía se abre en vivo');
    const prev = await repos.getLessonProgress(user.id, id);
    const ultima = prev?.transcripcion.filter((m) => m.role === 'sofia').at(-1);
    const guion = (lesson.contenido as { guion?: unknown }).guion;
    const start = deps.now().toISOString();
    const apertura: ChatMessage[] = ultima
      ? [ultima]
      : (Array.isArray(guion) ? guion : []).filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => msg(start, 'sofia', t));
    return { mensajes: await conVoz(deps, req.log, { userId: user.id, modo, mensajes: apertura }) };
  });

  app.post(endpoints.answerLesson.path, { preHandler: requireRole('servidor') }, async (req): Promise<LessonAnswerResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const body = parseInput(LessonAnswerRequest, req.body);
    const { lesson, routeId } = await lessonInRoute(user, id);
    if (lesson.tipo === 'practica') throw new HttpError(400, 'usa_practica', 'La práctica va por /practice/start');

    const prev = await repos.getLessonProgress(user.id, id);
    const historial = [...(prev?.transcripcion ?? [])];
    if (historial.length >= MAX_LESSON_MESSAGES) throw new HttpError(409, 'leccion_llena', 'La conversación llegó al máximo de mensajes');
    const respuestas = { ...(prev?.respuestas ?? {}) };
    const start = prev?.creadoEn.toISOString() ?? deps.now().toISOString();
    const learner = { nombre: user.nombre, canal: user.canal };
    const nuevos: ChatMessage[] = [];

    if (historial.length === 0) {
      // Sofía abre la conversación y se presenta como IA.
      const hello = await ai.tutor.greet({ learner, leccion: lesson });
      nuevos.push(msg(start, 'sofia', hello.mensaje.texto));
    }

    let correcta: boolean | null = null;
    let completada: boolean;
    const hasQuestions = questions(lesson).length > 0;
    if (lesson.tipo !== 'clase' && hasQuestions) {
      if (!body.preguntaId) throw new HttpError(400, 'falta_pregunta', 'Indica qué pregunta respondes');
      // La API califica (regla pura); Sofía solo acompaña con el mensaje.
      const graded = gradeAnswer(lesson, body.preguntaId, body.respuesta);
      if (!graded) throw new HttpError(400, 'pregunta_invalida', 'Esa pregunta no está en la lección');
      correcta = graded.correcta;
      respuestas[body.preguntaId] = respuestas[body.preguntaId] === true || graded.correcta;
      registrarFallo(respuestas, body.preguntaId, graded.correcta);
      const own = msg(start, 'servidor', graded.texto);
      const reply = await ai.tutor.reply({ learner, leccion: lesson, historial: [...historial, ...nuevos, own], preguntaId: body.preguntaId });
      nuevos.push(own, msg(start, 'sofia', reply.mensaje.texto));
      completada = lessonCompleted(lesson, respuestas);
    } else {
      // Clase con Sofía (o video sin pausas): conversación libre; Sofía dice cuándo terminó.
      const own = msg(start, 'servidor', body.respuesta);
      const reply = await ai.tutor.reply({ learner, leccion: lesson, historial: [...historial, ...nuevos, own], ...(body.preguntaId ? { preguntaId: body.preguntaId } : {}) });
      nuevos.push(own, msg(start, 'sofia', reply.mensaje.texto));
      correcta = reply.correcta;
      completada = lesson.tipo === 'clase' ? reply.leccionCompletada || Boolean(prev?.completadaEn) : true;
    }

    const events: StoredEvent[] = [];
    await repos.transaction(async (tx) => {
      const first = await repos.saveLessonProgress(tx, { userId: user.id, lessonId: id, transcripcion: [...historial, ...nuevos], respuestas, completada, now: deps.now() });
      if (first) {
        events.push(
          await recordEvent(deps, tx, { userId: user.id, entityId: user.entityId, tipo: 'leccion_completada', payload: { routeId, unitId: lesson.unitId, lessonId: id } }),
        );
      }
    });
    await copyToAnalytics(deps, req.log, events);
    if (events.length) await alCompletarLeccion(deps, req.log, user, lesson, respuestas);
    // Clase en vivo: Sofía responde hablando (el audio no se guarda en el avance).
    const mensajes = await conVoz(deps, req.log, { userId: user.id, modo: body.modo, mensajes: nuevos });
    return { correcta, mensajes, completada: completada || Boolean(prev?.completadaEn) };
  });
}
