import type { FastifyInstance } from 'fastify';
import { AdminDashboardQuery, endpoints, type AdminDashboardResponse } from '@servigov/contracts';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';

/**
 * Tablero /admin (D11/D13): las 5 consultas de `packages/analitica`, siempre filtradas por la
 * entidad de la sesión (admin y mentora ven solo la suya). La analítica solo lee.
 * Contenido también lo LEE: D14 saca de aquí la ruta de la entidad (solo ids y números).
 */
export async function dashboardRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get(endpoints.adminDashboard.path, { preHandler: requireRole('admin', 'mentora', 'contenido') }, async (req): Promise<AdminDashboardResponse> => {
    const user = currentUser(req);
    const q = parseInput(AdminDashboardQuery, req.query);
    const filtro = { entityId: user.entityId, ...q };
    const a = deps.analitica;
    try {
      const [avancePorRuta, criteriosDebiles, tiempoHastaValidacion, tasaDeAjuste, certificadosEmitidos] = await Promise.all([
        a.avancePorRuta(filtro),
        a.criteriosDebiles(filtro),
        a.tiempoHastaValidacion(filtro),
        a.tasaDeAjuste(filtro),
        a.certificadosEmitidos(filtro),
      ]);
      return { entityId: user.entityId, fuente: a.modo, avancePorRuta, criteriosDebiles, tiempoHastaValidacion, tasaDeAjuste, certificadosEmitidos };
    } catch (err) {
      req.log.error({ err }, 'La analítica no respondió');
      throw new HttpError(503, 'analitica_no_disponible', 'El tablero no está disponible ahora; inténtalo en un momento');
    }
  });
}
