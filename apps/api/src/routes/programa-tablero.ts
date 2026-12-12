import type { FastifyInstance } from 'fastify';
import { endpoints, ProgramDashboardQuery, type ProgramDashboardResponse } from '@servigov/contracts';
import { denominadoresPrograma } from '@servigov/db';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError, parseInput } from '../http';
import { currentUser } from '../plugins/session';
import { fuenteDemo } from '../services/tablero-demo';

/** Año calendario en Bogotá (UTC-5, sin horario de verano). */
const anioBogota = (d: Date) => new Date(d.getTime() - 5 * 60 * 60 * 1000).getUTCFullYear();

/**
 * Tablero del programa «Cuidadores de la Confianza» (specs §Programa, punto 6).
 * - `admin` (equipo del programa) ve todas las entidades; `enlace` solo la suya (filas y totales).
 *   El permiso se verifica aquí: cualquier otro rol recibe 403.
 * - Denominadores (servidores por entidad, puntos) desde Postgres; métricas desde la analítica.
 * - ANALITICA_DEMO=1: datos de ejemplo (`demo-`), marcados `datosDeEjemplo: true`.
 */
export async function programaTableroRoutes(app: FastifyInstance, deps: AppDeps, env: Env) {
  app.get(endpoints.programDashboard.path, async (req): Promise<ProgramDashboardResponse> => {
    const user = currentUser(req);
    if (user.rol !== 'admin' && user.rol !== 'enlace') throw new HttpError(403, 'sin_permiso', 'Tu rol no tiene acceso a esta acción');
    const q = parseInput(ProgramDashboardQuery, req.query);
    const ahora = deps.now();
    const anio = q.anio ?? anioBogota(ahora);
    const alcance = user.rol === 'enlace' ? { entityId: user.entityId } : null;
    const demo = env.ANALITICA_DEMO === '1';

    const { analitica, entidades, puntos } = demo
      ? await fuenteDemo(deps.analitica, ahora, alcance)
      : { analitica: deps.analitica, ...(await denominadoresPrograma(deps.repos.db, alcance ?? {})) };
    try {
      return await analitica.tableroPrograma({ anio, ahora, entidades, puntos, datosDeEjemplo: demo });
    } catch (err) {
      req.log.error({ err }, 'La analítica no respondió (tablero del programa)');
      throw new HttpError(503, 'analitica_no_disponible', 'El tablero no está disponible ahora; inténtalo en un momento');
    }
  });
}
