import type { FastifyInstance } from 'fastify';
import {
  AdminLearnerRouteUpdateRequest,
  endpoints,
  type AdminLearnerRouteResponse,
  type AdminPendingRoutesResponse,
  type DiagnosticRouteSuggestion,
  type User,
} from '@servigov/contracts';
import type { DiagnosticRow } from '@servigov/db';
import { appliedSkips, routeReviewState } from '../domain/diagnostic';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { emitEvent } from '../services/eventos';
import { loadMyRoute } from './me';

/** Sugerencia guardada → forma del contrato (con quién la revisó). */
export async function suggestionOut(deps: AppDeps, d: DiagnosticRow): Promise<DiagnosticRouteSuggestion> {
  const by = d.rutaRevisadaPor ? await deps.repos.getUser(d.rutaRevisadaPor) : null;
  return {
    sugeridas: d.sugerencia?.sugeridas ?? [],
    saltables: d.sugerencia?.saltables ?? [],
    paraPersona: d.sugerencia?.paraPersona ?? [],
    estado: d.rutaEstado ?? 'pendiente',
    revisadaPor: by ? { id: by.id, nombre: by.nombre } : null,
    revisadaEn: d.rutaRevisadaEn ? d.rutaRevisadaEn.toISOString() : null,
  };
}

/**
 * Ruta de un servidor vista por la mentora o el admin de su entidad: unidades para armar el
 * plan (D15/M21) y la ruta sugerida por el diagnóstico, que confirman o ajustan.
 */
export async function learnerRouteRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos } = deps;

  async function learnerOf(viewer: User, userId: string): Promise<User> {
    const u = await repos.getUser(userId).catch(() => null);
    if (!u || u.rol !== 'servidor' || u.entityId !== viewer.entityId) throw new HttpError(404, 'servidor_no_encontrado', 'No encontramos a esa persona en tu entidad');
    return u;
  }

  async function view(learner: User): Promise<AdminLearnerRouteResponse> {
    const [active, ruta, diag] = await Promise.all([repos.activeEnrollment(learner.id), loadMyRoute(deps, learner.id), repos.latestFinishedDiagnostic(learner.id)]);
    if (!active || !ruta) throw new HttpError(404, 'sin_ruta', 'Esta persona no tiene ruta asignada');
    const content = await repos.routeContent(active.route.id);
    return {
      servidor: { id: learner.id, nombre: learner.nombre },
      ruta: active.route,
      unidades: content.map((u) => ({
        unidad: u.unidad,
        orden: u.orden,
        obligatoria: u.obligatoria,
        saltada: active.enrollment.unidadesSaltadas.includes(u.unidad.id),
        estado: ruta.unidades.find((x) => x.unidad.id === u.unidad.id)?.estado ?? 'bloqueada',
        lecciones: u.lecciones.map((l) => ({ id: l.id, titulo: l.titulo, tipo: l.tipo })),
      })),
      avance: ruta.avance,
      diagnostico:
        diag && diag.terminadoEn
          ? { fortalezas: diag.fortalezas, focos: diag.focos, sugerencia: await suggestionOut(deps, diag), terminadoEn: diag.terminadoEn.toISOString() }
          : null,
    };
  }

  const roles = requireRole('mentora', 'admin');

  app.get(endpoints.adminLearnerRoute.path, { preHandler: roles }, async (req) => {
    const { userId } = req.params as { userId: string };
    return view(await learnerOf(currentUser(req), userId));
  });

  app.put(endpoints.adminUpdateLearnerRoute.path, { preHandler: roles }, async (req): Promise<AdminLearnerRouteResponse> => {
    const viewer = currentUser(req);
    const { userId } = req.params as { userId: string };
    const learner = await learnerOf(viewer, userId);
    const { unidadesSaltadas } = parseInput(AdminLearnerRouteUpdateRequest, req.body);
    const active = await repos.activeEnrollment(learner.id);
    if (!active) throw new HttpError(404, 'sin_ruta', 'Esta persona no tiene ruta asignada');
    const content = await repos.routeContent(active.route.id);
    const units = content.map((u) => ({ unitId: u.unidad.id, obligatoria: u.obligatoria }));
    const unknown = unidadesSaltadas.filter((id) => !units.some((u) => u.unitId === id));
    if (unknown.length) throw new HttpError(400, 'unidad_invalida', 'Esas unidades no están en la ruta', { unidades: unknown });
    const required = unidadesSaltadas.filter((id) => units.find((u) => u.unitId === id)?.obligatoria);
    if (required.length) throw new HttpError(400, 'unidad_obligatoria', 'Una unidad obligatoria no se puede saltar', { unidades: required });
    const elegidas = [...new Set(unidadesSaltadas)];

    await repos.setSkippedUnits(learner.id, active.route.id, elegidas);
    const diag = await repos.latestFinishedDiagnostic(learner.id);
    let estado: 'confirmada' | 'ajustada' | null = null;
    if (diag?.sugerencia) {
      estado = routeReviewState(appliedSkips(units, diag.sugerencia.saltables), elegidas);
      await repos.reviewDiagnosticRoute(diag.id, estado, viewer.id, deps.now());
    }
    await emitEvent(deps, req.log, {
      userId: learner.id,
      entityId: learner.entityId,
      tipo: 'ruta_revisada',
      payload: { routeId: active.route.id, unidadesSaltadas: elegidas, revisadaPor: viewer.id, estado },
    });
    return view(learner);
  });

  app.get(endpoints.adminPendingRoutes.path, { preHandler: roles }, async (req): Promise<AdminPendingRoutesResponse> => {
    const viewer = currentUser(req);
    const rows = await repos.pendingRouteDiagnostics(viewer.entityId);
    return {
      items: await Promise.all(
        rows.map(async (r) => ({
          servidor: { id: r.d.userId, nombre: r.nombre },
          terminadoEn: r.d.terminadoEn!.toISOString(),
          sugerencia: await suggestionOut(deps, r.d),
        })),
      ),
    };
  });
}
