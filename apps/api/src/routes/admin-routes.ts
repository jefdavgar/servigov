import type { FastifyInstance } from 'fastify';
import { endpoints, type AdminRouteResponse, type AdminRoutesResponse, type Route, type User } from '@servigov/contracts';
import { normalizeRouteUnits, routeRuleError, routeUpdateSchema } from '../domain/route-design';
import type { AppDeps } from '../deps';
import { HttpError } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { recordEvent } from '../services/eventos';

/**
 * Diseñador de rutas (D14, P1): orden de las unidades, cuáles son obligatorias y el umbral.
 * Editan admin y contenido; la mentora lee. Siempre dentro de la entidad de la sesión.
 * Cambiar la ruta no toca certificados ya emitidos ni intentos.
 */
export async function adminRouteRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos } = deps;

  async function routeOf(viewer: User, id: string): Promise<Route> {
    const r = await repos.getRoute(id).catch(() => null);
    if (!r || r.entityId !== viewer.entityId) throw new HttpError(404, 'ruta_no_encontrada', 'No encontramos esa ruta en tu entidad');
    return r;
  }

  const view = async (ruta: Route): Promise<AdminRouteResponse> => ({
    ruta,
    unidades: await repos.routeUnits(ruta.id),
    catalogo: await repos.listUnits(),
  });

  const readers = requireRole('admin', 'contenido', 'mentora');

  app.get(endpoints.adminListRoutes.path, { preHandler: readers }, async (req): Promise<AdminRoutesResponse> => ({
    rutas: await repos.listRoutes(currentUser(req).entityId),
  }));

  app.get(endpoints.adminGetRoute.path, { preHandler: readers }, async (req): Promise<AdminRouteResponse> => {
    const { id } = req.params as { id: string };
    return view(await routeOf(currentUser(req), id));
  });

  app.put(endpoints.adminUpdateRoute.path, { preHandler: requireRole('admin', 'contenido') }, async (req): Promise<AdminRouteResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const ruta = await routeOf(user, id);
    const actuales = await repos.routeUnits(id);
    const parsed = routeUpdateSchema(actuales.map((u) => u.unitId)).safeParse(req.body ?? {});
    if (!parsed.success) {
      const e = routeRuleError(parsed.error);
      throw new HttpError(400, e.code, e.message, e.details);
    }
    const { unidades, ...datos } = parsed.data;
    const patch = Object.fromEntries(Object.entries(datos).filter(([, v]) => v !== undefined)) as Partial<Route>;
    const orden = unidades ? normalizeRouteUnits(unidades) : undefined;

    const cambios = [
      ...(['nombre', 'canal', 'diagnosticoActivo', 'umbral'] as const).filter((k) => k in patch && patch[k] !== ruta[k]),
      ...(orden && orden.some((u) => {
        const prev = actuales.find((a) => a.unitId === u.unitId)!;
        return prev.orden !== u.orden || prev.obligatoria !== u.obligatoria;
      })
        ? ['unidades']
        : []),
    ];

    await repos.transaction(async (tx) => {
      await repos.updateRoute(tx, id, patch, orden);
      // Solo Postgres: `ruta_actualizada` no es un evento del tablero.
      await recordEvent(deps, tx, { userId: user.id, entityId: user.entityId, tipo: 'ruta_actualizada', payload: { routeId: id, cambios } });
    });
    return view((await repos.getRoute(id))!);
  });
}
