import type { FastifyInstance } from 'fastify';
import {
  buildPath,
  endpoints,
  isHumanValidated,
  MeActivateRequest,
  type MeActivateResponse,
  type MyAttemptsResponse,
  type MyRouteResponse,
} from '@servigov/contracts';
import { buildMyRoute } from '../domain/route';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { emitEvent } from '../services/eventos';
import { estadoPrograma } from '../services/programa';

/** Ruta personalizada de una persona: contenido + avance validado. */
export async function loadMyRoute(deps: AppDeps, userId: string): Promise<MyRouteResponse | null> {
  const { repos } = deps;
  const active = await repos.activeEnrollment(userId);
  if (!active) return null;
  const [units, summaries, completed, programa] = await Promise.all([
    repos.routeContent(active.route.id),
    repos.attemptSummaries([userId]),
    repos.eventPayloads(userId, 'leccion_completada'),
    estadoPrograma(deps, userId),
  ]);
  const practices = (summaries.get(userId) ?? [])
    .filter((s) => s.unitId !== null)
    .map((s) => ({ unitId: s.unitId!, attempt: s.attempt, revision: s.revision }));
  const leccionesHechas = new Set(completed.map((p) => p['lessonId']).filter((x): x is string => typeof x === 'string'));
  return buildMyRoute({
    route: active.route,
    units,
    // Programa: lo que falta de un nivel ya dominado deja de recomendarse (solo vuelve como repaso).
    unidadesSaltadas: [...active.enrollment.unidadesSaltadas, ...programa.progreso.unidadesDominadas],
    leccionesHechas,
    practices,
    logradas: new Set(programa.logradas.keys()),
  });
}

export async function meRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get(endpoints.myRoute.path, { preHandler: requireRole() }, async (req): Promise<MyRouteResponse> => {
    const r = await loadMyRoute(deps, currentUser(req).id);
    if (!r) throw new HttpError(404, 'sin_ruta', 'Aún no tienes una ruta asignada');
    return r;
  });

  // Activar la cuenta (M03/D02): solo lo mínimo (nombre y canal) y la autorización de datos.
  app.post(endpoints.meActivate.path, { preHandler: requireRole() }, async (req): Promise<MeActivateResponse> => {
    const user = currentUser(req);
    const body = parseInput(MeActivateRequest, req.body);
    const now = deps.now();
    const usuario = await deps.repos.activateUser(user.id, { nombre: body.nombre, canal: body.canal, now });
    if (!usuario) throw new HttpError(404, 'usuario_no_encontrado', 'No encontramos tu cuenta');
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'cuenta_activada', payload: { canal: body.canal } });
    return { usuario, activadaEn: now.toISOString() };
  });

  // Mis prácticas: estado y enlace a la devolución. La nota solo aparece si una persona la validó.
  app.get(endpoints.myAttempts.path, { preHandler: requireRole() }, async (req): Promise<MyAttemptsResponse> => {
    const user = currentUser(req);
    const own = (await deps.repos.attemptSummaries([user.id])).get(user.id) ?? [];
    const mentorIds = [...new Set(own.flatMap((s) => (s.revision ? [s.revision.mentorId] : [])))];
    const mentors = new Map<string, string>();
    for (const id of mentorIds) mentors.set(id, (await deps.repos.getUser(id))?.nombre ?? 'Mentora');
    const cases = new Map<string, string>();
    for (const id of new Set(own.flatMap((s) => (s.attempt.caseId ? [s.attempt.caseId] : [])))) cases.set(id, (await deps.repos.getCase(id))?.titulo ?? id);
    return {
      intentos: own.toReversed().map((s) => {
        const validado = isHumanValidated(s.attempt.estado) && s.revision !== null;
        return {
          attemptId: s.attempt.id,
          caso: s.attempt.caseId ? { id: s.attempt.caseId, titulo: cases.get(s.attempt.caseId)! } : null,
          modo: s.attempt.modo,
          estado: s.attempt.estado,
          creadoEn: s.attempt.creadoEn,
          validado,
          totalFinal: validado ? s.revision!.totalFinal : null,
          validadoPor: validado ? { id: s.revision!.mentorId, nombre: mentors.get(s.revision!.mentorId)! } : null,
          devolucion: buildPath(endpoints.myFeedback.path, { attemptId: s.attempt.id }),
        };
      }),
    };
  });
}
