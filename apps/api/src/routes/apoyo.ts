import type { FastifyInstance } from 'fastify';
import { ApoyoUsoRequest, endpoints, type ApoyoContentResponse, type OkResponse } from '@servigov/contracts';
import type { AppDeps } from '../deps';
import { parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { loadApoyoContent } from '../services/apoyo';
import { emitEvent } from '../services/eventos';

/**
 * Apoyo en vivo en el puesto (specs §Programa punto 3). Cualquier rol con sesión.
 * El uso se mide solo con lo del contrato: ni texto de lo que pasó ni XP.
 */
export async function apoyoRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get(endpoints.apoyoContent.path, { preHandler: requireRole() }, async (req, reply): Promise<ApoyoContentResponse> => {
    // Privado (exige sesión) pero estático: el navegador lo puede guardar para usarlo sin red.
    reply.header('cache-control', 'private, max-age=3600');
    return loadApoyoContent(undefined, req.log);
  });

  app.post(endpoints.apoyoUso.path, { preHandler: requireRole() }, async (req): Promise<OkResponse> => {
    const user = currentUser(req);
    const { ejercicio, completado, ayudo } = parseInput(ApoyoUsoRequest, req.body);
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'apoyo_usado', payload: { ejercicio, completado, ayudo } });
    return { ok: true };
  });
}
