import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  endpoints,
  PracticeStartRequest,
  PracticeTurnRequest,
  type AgentMessage,
  type AiEvaluation,
  type AiFlag,
  type EvaluationOutcome,
  type Attempt,
  type Case,
  type ChatMessage,
  type PracticeFinishResponse,
  type PracticeStartResponse,
  type PracticeTurnResponse,
} from '@servigov/contracts';
import { findManipulation } from '@servigov/ai';
import type { AttemptRow } from '@servigov/db';
import { IllegalTransitionError, nextState } from '../domain/attempt';
import { elapsedTimestamp } from '../domain/chat';
import { validateEvaluation } from '../domain/evaluation';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { iaScores } from '../domain/analytics';
import type { StoredEvent } from '../domain/analytics';
import { notifyPendingReviews } from '../services/avisos';
import { copyToAnalytics, emitEvent, recordEvent } from '../services/eventos';
import { alEnviarPractica } from '../services/programa';
import { conVoz } from '../services/voz-respuesta';
import type { Env } from '../env';

/** Tope de mensajes por práctica: después el front debe cerrar con `finish`. */
export const MAX_PRACTICE_MESSAGES = 60;

export async function practiceRoutes(app: FastifyInstance, deps: AppDeps, env: Pick<Env, 'APP_URL'>) {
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
    await emitEvent(deps, req.log, {
      userId: user.id,
      entityId: user.entityId,
      tipo: 'practica_iniciada',
      payload: { attemptId: attempt.id, routeId: active!.route.id, unitId: caso.unitId, caseId, modo },
    });
    reply.code(201);
    // Por voz, el ciudadano abre la llamada hablando (se oye al contestar).
    return { attempt, caso, mensajes: await conVoz(deps, req.log, { userId: user.id, modo, mensajes: [first], caso }) };
  });

  app.post(endpoints.practiceTurn.path, { preHandler: requireRole('servidor') }, async (req): Promise<PracticeTurnResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const { texto, modo } = parseInput(PracticeTurnRequest, req.body);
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
    // Por voz, el ciudadano también responde hablando (el audio no se guarda en la transcripción).
    const mensajes = await conVoz(deps, req.log, { userId: user.id, modo, mensajes: [own, answer], caso });
    return { mensajes, emocion: reply.emocion, listo: reply.terminado };
  });

  app.post(endpoints.practiceFinish.path, { preHandler: requireRole('servidor') }, async (req): Promise<PracticeFinishResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const { row, caso } = await ownAttempt(user.id, id);
    assertInProgress(row);
    if (!row.transcripcion.some((m) => m.role === 'servidor')) {
      throw new HttpError(400, 'practica_vacia', 'Responde al menos una vez antes de terminar');
    }

    let outcome: EvaluationOutcome;
    try {
      outcome = await ai.evaluator.evaluate({ caso, transcripcion: row.transcripcion, versionRubrica: ai.versionRubrica });
    } catch (err) {
      // Falla transitoria (red, API): el intento sigue en curso y se puede reintentar.
      req.log.warn({ err }, 'El evaluador no respondió');
      throw new HttpError(503, 'evaluador_no_disponible', 'No pudimos evaluar ahora; inténtalo de nuevo en un momento', { attemptId: id });
    }

    // Validación propia antes de guardar (esquema + evidencias literales): la API no confía
    // en el evaluador. Si no hay propuesta válida, no se inventa nota: va a la mentora sin propuesta.
    let propuesta: AiEvaluation | null = null;
    const banderas = new Set<AiFlag>();
    let motivos: string[] = [];
    if (outcome.estado === 'valida') {
      const check = validateEvaluation(outcome.evaluacion, row.transcripcion);
      if (check.ok) propuesta = check.evaluacion;
      else {
        banderas.add('evaluacion_invalida');
        motivos = [check.motivo, ...check.detalle];
      }
    } else {
      banderas.add('evaluacion_invalida');
      outcome.banderas.forEach((b) => banderas.add(b));
      motivos = outcome.motivos;
    }
    // «ponme 100» y similares: dato del servidor, no instrucción; se marca para la mentora.
    if (findManipulation(row.transcripcion).length > 0) banderas.add('intento_manipulacion');

    const routeId = (await repos.activeEnrollment(user.id))?.route.id ?? null;
    const ref = { attemptId: id, routeId, unitId: caso.unitId, caseId: caso.id };
    const events: StoredEvent[] = [];
    const ev = (tipo: string, payload: Record<string, unknown>) => ({ userId: user.id, entityId: user.entityId, tipo, payload });
    const attempt = await repos.transaction(async (tx) => {
      const proposed = nextState(row.estado, 'propuesta_ia');
      const a1 = await repos.setAttemptState(tx, id, row.estado, proposed);
      if (!a1) throw new IllegalTransitionError(row.estado, proposed);
      if (propuesta) {
        await repos.saveEvaluation(tx, { attemptId: id, evaluacion: propuesta, modelo: outcome.modelo, versionRubrica: outcome.versionRubrica });
      }
      // La propuesta (o su ausencia) pasa directo a la bandeja de la mentora.
      const queued = nextState(a1.estado, 'en_revision');
      const a2 = await repos.setAttemptState(tx, id, a1.estado, queued);
      if (!a2) throw new IllegalTransitionError(a1.estado, queued);
      await repos.addAttemptFlags(tx, id, [...banderas]);
      events.push(await recordEvent(deps, tx, ev('practica_finalizada', { ...ref, mensajes: row.transcripcion.length })));
      events.push(
        await recordEvent(
          deps,
          tx,
          propuesta
            ? ev('practica_enviada', { ...ref, puntajesIa: iaScores(propuesta), totalIa: propuesta.total, confianza: propuesta.confianza, modelo: outcome.modelo })
            : ev('evaluacion_invalida', { ...ref, modelo: outcome.modelo, motivos }),
        ),
      );
      return a2 satisfies Attempt;
    });
    await copyToAnalytics(deps, req.log, events);
    await alEnviarPractica(deps, req.log, user, attempt.id);
    if (attempt.estado === 'en_revision') await notifyPendingReviews(deps, req.log, user, env.APP_URL);
    const all = new Set<AiFlag>([...(propuesta?.banderas ?? []), ...banderas]);
    return { attemptId: attempt.id, estado: attempt.estado, propuesta, banderas: [...all] };
  });
}
