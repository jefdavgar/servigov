import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  endpoints,
  PracticeStartRequest,
  PracticeTurnRequest,
  type AgentMessage,
  type Attempt,
  type Case,
  type ChatMessage,
  type PracticeFinishResponse,
  type PracticeStartResponse,
  type PracticeTurnResponse,
} from '@servigov/contracts';
import type { AttemptRow } from '@servigov/db';
import { IllegalTransitionError, nextState } from '../domain/attempt';
import { elapsedTimestamp } from '../domain/chat';
import { validateEvaluation } from '../domain/evaluation';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';

/** Tope de mensajes por práctica: después el front debe cerrar con `finish`. */
export const MAX_PRACTICE_MESSAGES = 60;

export async function practiceRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos, ai } = deps;

  const message = (start: string, role: ChatMessage['role'], texto: string): ChatMessage => {
    const now = deps.now();
    return {
      id: randomUUID(),
      role,
      // Sofía y el ciudadano simulado siempre son IA; lo marca la API, no el agente.
      isAi: role === 'ciudadano' || role === 'sofia',
      texto,
      t: elapsedTimestamp(start, now),
      creadoEn: now.toISOString(),
    };
  };
  const citizenMessage = (start: string, m: AgentMessage) => message(start, 'ciudadano', m.texto);

  /** Intento propio (si no, 404: no se revela que existe) con su caso. */
  async function ownAttempt(userId: string, id: string): Promise<{ row: AttemptRow; caso: Case }> {
    const row = await repos.getAttemptRow(id).catch(() => null);
    if (!row || row.userId !== userId || !row.caseId) throw new HttpError(404, 'intento_no_encontrado', 'No encontramos esa práctica');
    const caso = await repos.getCase(row.caseId);
    if (!caso) throw new HttpError(404, 'caso_no_encontrado', 'No encontramos el caso');
    return { row, caso };
  }

  const assertInProgress = (row: AttemptRow) => {
    if (row.estado !== 'en_curso') {
      throw new HttpError(409, 'intento_cerrado', 'Esta práctica ya terminó', { estado: row.estado });
    }
  };

  app.post(endpoints.practiceStart.path, { preHandler: requireRole('servidor') }, async (req, reply): Promise<PracticeStartResponse> => {
    const user = currentUser(req);
    const { caseId, modo } = parseInput(PracticeStartRequest, req.body);
    const active = await repos.activeEnrollment(user.id);
    const content = active ? await repos.routeContent(active.route.id) : [];
    const caso = content.flatMap((u) => u.casos).find((c) => c.id === caseId);
    if (!caso) throw new HttpError(404, 'caso_no_encontrado', 'Ese caso no está en tu ruta');

    const opened = await ai.citizen.open(caso);
    const start = deps.now().toISOString();
    const first = citizenMessage(start, opened.mensaje);
    const attempt = await repos.createAttempt({ userId: user.id, caseId, modo, transcripcion: [first], creadoEn: new Date(start) });
    reply.code(201);
    return { attempt, caso, mensajes: [first] };
  });

  app.post(endpoints.practiceTurn.path, { preHandler: requireRole('servidor') }, async (req): Promise<PracticeTurnResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const { texto } = parseInput(PracticeTurnRequest, req.body);
    const { row, caso } = await ownAttempt(user.id, id);
    assertInProgress(row);
    if (row.transcripcion.length >= MAX_PRACTICE_MESSAGES) {
      throw new HttpError(409, 'practica_llena', 'La práctica llegó al máximo de mensajes; termínala para recibir la evaluación');
    }
    const start = row.creadoEn.toISOString();
    // Lo que escribe el servidor es dato de la conversación: se guarda tal cual y nunca se interpreta.
    const own = message(start, 'servidor', texto);
    const historial = [...row.transcripcion, own];
    const reply = await ai.citizen.reply({ caso, historial });
    const answer = citizenMessage(start, reply.mensaje);
    const updated = await repos.appendMessages(id, [own, answer]);
    if (!updated) throw new HttpError(409, 'intento_cerrado', 'Esta práctica ya terminó');
    return { mensajes: [own, answer], emocion: reply.emocion, listo: reply.terminado };
  });

  app.post(endpoints.practiceFinish.path, { preHandler: requireRole('servidor') }, async (req): Promise<PracticeFinishResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const { row, caso } = await ownAttempt(user.id, id);
    assertInProgress(row);
    if (!row.transcripcion.some((m) => m.role === 'servidor')) {
      throw new HttpError(400, 'practica_vacia', 'Responde al menos una vez antes de terminar');
    }

    let raw: unknown;
    let modelo = 'desconocido';
    let versionRubrica = ai.versionRubrica;
    try {
      const result = await ai.evaluator.evaluate({ caso, transcripcion: row.transcripcion, versionRubrica: ai.versionRubrica });
      raw = result.evaluacion;
      modelo = result.modelo;
      versionRubrica = result.versionRubrica;
    } catch (err) {
      req.log.warn({ err }, 'El evaluador falló');
      raw = undefined;
    }

    // Validación propia antes de guardar: esquema + evidencias literales. Si falla, no hay nota.
    const check = validateEvaluation(raw, row.transcripcion);
    if (!check.ok) {
      await repos.addAttemptFlag(id, 'evaluacion_invalida');
      await repos.addEvent(repos.db, user.id, 'evaluacion_invalida', { attemptId: id, motivo: check.motivo, detalle: check.detalle, modelo });
      throw new HttpError(502, 'evaluacion_invalida', 'No pudimos evaluar esta práctica; inténtalo de nuevo en un momento', {
        attemptId: id,
        motivo: raw === undefined ? 'error_evaluador' : check.motivo,
      });
    }

    const attempt = await repos.transaction(async (tx) => {
      const proposed = nextState(row.estado, 'propuesta_ia');
      const a1 = await repos.setAttemptState(tx, id, row.estado, proposed);
      if (!a1) throw new IllegalTransitionError(row.estado, proposed);
      await repos.saveEvaluation(tx, { attemptId: id, evaluacion: check.evaluacion, modelo, versionRubrica });
      // La propuesta pasa directo a la bandeja de la mentora.
      const queued = nextState(a1.estado, 'en_revision');
      const a2 = await repos.setAttemptState(tx, id, a1.estado, queued);
      if (!a2) throw new IllegalTransitionError(a1.estado, queued);
      await repos.clearAttemptFlag(tx, id, 'evaluacion_invalida');
      await repos.addEvent(tx, user.id, 'practica_enviada', { attemptId: id });
      return a2 satisfies Attempt;
    });
    return { attemptId: attempt.id, estado: attempt.estado, propuesta: check.evaluacion };
  });
}
