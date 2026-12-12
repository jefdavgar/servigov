import type { FastifyInstance } from 'fastify';
import {
  endpoints,
  ReviewsQuery,
  ReviewSubmitRequest,
  type AiFlag,
  type FeedbackResponse,
  type ReviewQueueItem,
  type ReviewsResponse,
  type ReviewSubmitResponse,
} from '@servigov/contracts';
import { toAttempt } from '@servigov/db';
import { IllegalTransitionError, nextState } from '../domain/attempt';
import { buildFeedback } from '../domain/feedback';
import { reviewPriority, sortReviewQueue } from '../domain/queue';
import { buildHumanReview, canReview } from '../domain/review';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { validatedScores, type StoredEvent } from '../domain/analytics';
import { copyToAnalytics, recordEvent } from '../services/eventos';
import { createQueueSuggester } from '../services/jev';
import { alValidarPractica } from '../services/programa';
import { getCaseContent } from '@servigov/ai';
import { BorradorCaso } from '@servigov/fuentes';

/** Revisión humana (mentora) y devolución al servidor. */
export async function reviewRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos } = deps;
  const suggest = createQueueSuggester(deps.decisiones);
  /** Datos oficiales del caso (los que el servidor debía decir): base de datos o `content/casos`. */
  const officialData = async (caseId: string | null): Promise<string[]> => {
    if (!caseId) return [];
    const fromContent = getCaseContent(caseId)?.datosCorrectos;
    if (fromContent) return fromContent;
    // Casos aprobados desde una ficha SUIT: los datos correctos viven en su borrador.
    const row = await repos.getCaseRow(caseId);
    const parsed = row?.borrador ? BorradorCaso.safeParse(row.borrador) : null;
    return parsed?.success ? parsed.data.caso.datosCorrectos : [];
  };

  app.get(endpoints.listReviews.path, { preHandler: requireRole('mentora') }, async (req): Promise<ReviewsResponse> => {
    const mentora = currentUser(req);
    const { status } = parseInput(ReviewsQuery, req.query);
    const rows = await repos.reviewRows(mentora.entityId, status === 'pending' ? ['en_revision'] : ['validado', 'certificado_emitido']);
    const userIds = [...new Set(rows.map((r) => r.servidor.id))];
    const [summaries, certRequests] = await Promise.all([
      repos.attemptSummaries(userIds),
      repos.userIdsWithEvent(userIds, 'certificado_solicitado'),
    ]);
    const items: ReviewQueueItem[] = await Promise.all(
      rows.map(async (r) => {
        const own = summaries.get(r.servidor.id) ?? [];
        const previous = own.filter((s) => s.attempt.creadoEn < r.attempt.creadoEn && s.attempt.id !== r.attempt.id);
        const previousTotals = previous
          .map((s) => s.revision?.totalFinal ?? s.evaluacion?.total)
          .filter((x): x is number => typeof x === 'number');
        const unitId = own.find((s) => s.attempt.id === r.attempt.id)?.unitId ?? null;
        const totalAnterior = previous.filter((s) => s.unitId === unitId && s.revision).at(-1)?.revision?.totalFinal ?? null;
        const banderas = [...new Set<AiFlag>([...(r.evaluacion?.banderas ?? []), ...r.banderasSistema])];
        const certificateRequested = certRequests.has(r.servidor.id);
        // Jev solo en la bandeja pendiente: ordena y agrega señales; no toca el intento.
        const sugerencia =
          status === 'pending'
            ? await suggest(
                r.attempt.id,
                {
                  transcripcion: r.attempt.transcripcion,
                  datosOficiales: await officialData(r.caso?.id ?? null),
                  confianzaIa: r.evaluacion?.confianza ?? null,
                  totalIa: r.evaluacion?.total ?? null,
                  totalAnterior,
                  certificadoSolicitado: certificateRequested,
                },
                req.log,
              )
            : undefined;
        return {
          attemptId: r.attempt.id,
          servidor: { id: r.servidor.id, nombre: r.servidor.nombre },
          caso: r.caso,
          modo: r.attempt.modo,
          estado: r.attempt.estado,
          creadoEn: r.attempt.creadoEn,
          propuesta: r.evaluacion,
          banderas,
          prioridad: reviewPriority({
            evaluacion: r.evaluacion,
            previousTotals,
            certificateRequested,
            systemFlags: r.banderasSistema,
          }),
          transcripcion: r.attempt.transcripcion,
          ...(sugerencia ? { sugerencia } : {}),
        };
      }),
    );
    return { items: status === 'pending' ? sortReviewQueue(items) : items.reverse() };
  });

  app.post(endpoints.submitReview.path, { preHandler: requireRole('mentora') }, async (req): Promise<ReviewSubmitResponse> => {
    const mentora = currentUser(req);
    const { attemptId } = req.params as { attemptId: string };
    const body = parseInput(ReviewSubmitRequest, req.body);
    const row = await repos.getAttemptRow(attemptId).catch(() => null);
    if (!row) throw new HttpError(404, 'intento_no_encontrado', 'No encontramos ese intento');
    const owner = await repos.getUser(row.userId);
    if (!owner || !canReview(mentora, owner)) {
      throw new HttpError(403, 'otra_entidad', 'Solo una mentora de la entidad del servidor puede revisar');
    }
    const to = nextState(row.estado, 'validado');
    const stored = await repos.getEvaluation(attemptId);
    const revision = buildHumanReview({
      attemptId,
      mentorId: mentora.id,
      evaluacion: stored?.evaluacion ?? null,
      request: body,
      now: deps.now(),
    });
    const [caso, enrollment] = await Promise.all([row.caseId ? repos.getCase(row.caseId) : null, repos.activeEnrollment(owner.id)]);
    const events: StoredEvent[] = [];
    const attempt = await repos.transaction(async (tx) => {
      const a = await repos.setAttemptState(tx, attemptId, row.estado, to);
      if (!a) throw new IllegalTransitionError(row.estado, to);
      await repos.saveReview(tx, revision);
      events.push(
        await recordEvent(deps, tx, {
          userId: owner.id,
          entityId: owner.entityId,
          tipo: 'practica_validada',
          payload: {
            attemptId,
            routeId: enrollment?.route.id ?? null,
            unitId: caso?.unitId ?? null,
            mentorId: mentora.id,
            decision: revision.decision,
            puntajes: validatedScores(revision),
            totalIa: stored?.evaluacion.total ?? null,
            totalFinal: revision.totalFinal,
          },
        }),
      );
      return a;
    });
    await copyToAnalytics(deps, req.log, events);
    await alValidarPractica(deps, req.log, owner, attemptId);
    return { revision, attempt };
  });

  app.get(endpoints.myFeedback.path, { preHandler: requireRole() }, async (req): Promise<FeedbackResponse> => {
    const user = currentUser(req);
    const { attemptId } = req.params as { attemptId: string };
    const row = await repos.getAttemptRow(attemptId).catch(() => null);
    if (!row || row.userId !== user.id) throw new HttpError(404, 'intento_no_encontrado', 'No encontramos ese intento');
    const [stored, revision] = await Promise.all([repos.getEvaluation(attemptId), repos.getReview(attemptId)]);
    const mentor = revision ? await repos.getUser(revision.mentorId) : null;
    return buildFeedback({
      attempt: toAttempt(row),
      propuesta: stored?.evaluacion ?? null,
      revision,
      mentor: mentor ? { id: mentor.id, nombre: mentor.nombre } : null,
    });
  });
}
