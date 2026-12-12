import type { FastifyInstance } from 'fastify';
import { endpoints, MetricasQuery, type MetricasRetoResponse } from '@servigov/contracts';
import { denominadoresPrograma } from '@servigov/db';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError, parseInput } from '../http';
import { currentUser } from '../plugins/session';
import { fuenteDemo } from '../services/tablero-demo';

/** Año calendario en Bogotá (UTC-5, sin horario de verano). */
const anioBogota = (d: Date) => new Date(d.getTime() - 5 * 60 * 60 * 1000).getUTCFullYear();

/**
 * Métricas del reto (acceso, uso, recurrencia, satisfacción y recertificación; docs/metricas-reto.md).
 * Mismo alcance que el tablero del programa: `admin` ve todas las entidades, `enlace` solo la suya;
 * cualquier otro rol recibe 403. Solo conteos y porcentajes.
 */
export async function programaMetricasRoutes(app: FastifyInstance, deps: AppDeps, env: Env) {
  app.get(endpoints.programMetrics.path, async (req): Promise<MetricasRetoResponse> => {
    const user = currentUser(req);
    if (user.rol !== 'admin' && user.rol !== 'enlace') throw new HttpError(403, 'sin_permiso', 'Tu rol no tiene acceso a esta acción');
    const q = parseInput(MetricasQuery, req.query);
    const ahora = deps.now();
    const anio = q.anio ?? anioBogota(ahora);
    const alcance = user.rol === 'enlace' ? { entityId: user.entityId } : null;
    const demo = env.ANALITICA_DEMO === '1';

    const { analitica, entidades, puntos } = demo
      ? await fuenteDemo(deps.analitica, ahora, alcance)
      : { analitica: deps.analitica, ...(await denominadoresPrograma(deps.repos.db, alcance ?? {})) };
    try {
      return await analitica.metricasReto({ anio, ahora, entidades, puntos, datosDeEjemplo: demo });
    } catch (err) {
      req.log.error({ err }, 'La analítica no respondió (métricas del reto)');
      throw new HttpError(503, 'analitica_no_disponible', 'Las métricas no están disponibles ahora; inténtalo en un momento');
    }
  });
}
