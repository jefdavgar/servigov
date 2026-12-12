import type { FastifyInstance } from 'fastify';
import { endpoints, type MyRouteResponse } from '@servigov/contracts';
import { buildMyRoute } from '../domain/route';
import type { AppDeps } from '../deps';
import { HttpError } from '../http';
import { currentUser, requireRole } from '../plugins/session';

/** Ruta personalizada de una persona: contenido + avance validado. */
export async function loadMyRoute(deps: AppDeps, userId: string): Promise<MyRouteResponse | null> {
  const { repos } = deps;
  const active = await repos.activeEnrollment(userId);
  if (!active) return null;
  const [units, summaries, completed] = await Promise.all([
    repos.routeContent(active.route.id),
    repos.attemptSummaries([userId]),
    repos.eventPayloads(userId, 'leccion_completada'),
  ]);
  const practices = (summaries.get(userId) ?? [])
    .filter((s) => s.unitId !== null)
    .map((s) => ({ unitId: s.unitId!, attempt: s.attempt, revision: s.revision }));
  const leccionesHechas = new Set(completed.map((p) => p['lessonId']).filter((x): x is string => typeof x === 'string'));
  return buildMyRoute({
    route: active.route,
    units,
    unidadesSaltadas: active.enrollment.unidadesSaltadas,
    leccionesHechas,
    practices,
  });
}

export async function meRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get(endpoints.myRoute.path, { preHandler: requireRole() }, async (req): Promise<MyRouteResponse> => {
    const r = await loadMyRoute(deps, currentUser(req).id);
    if (!r) throw new HttpError(404, 'sin_ruta', 'Aún no tienes una ruta asignada');
    return r;
  });
}
