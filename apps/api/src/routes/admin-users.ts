import type { FastifyInstance } from 'fastify';
import {
  AdminCreateUserRequest,
  AdminListUsersQuery,
  endpoints,
  type AdminCreateUserResponse,
  type AdminListUsersResponse,
  type AdminResendInvitationResponse,
} from '@servigov/contracts';
import { accessState } from '../domain/access';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { entityFromQuery } from '../services/entity-scope';
import { emitEvent } from '../services/eventos';
import { invitationMail } from '../services/mailer';
import { loadMyRoute } from './me';

/**
 * Alta e invitación: admin (equipo del programa) y enlace (su entidad; solo invita servidores).
 * Las altas y reenvíos van siempre a la entidad de la sesión; el listado admite `?entityId=` solo para admin.
 */
export async function adminUserRoutes(app: FastifyInstance, deps: AppDeps, env: Env) {
  const { repos } = deps;

  app.post(endpoints.adminCreateUser.path, { preHandler: requireRole('admin', 'enlace') }, async (req, reply): Promise<AdminCreateUserResponse> => {
    const admin = currentUser(req);
    const body = parseInput(AdminCreateUserRequest, req.body);
    if (admin.rol === 'enlace' && body.rol !== 'servidor') throw new HttpError(403, 'rol_no_permitido', 'El enlace solo invita servidores de su entidad');
    if (await repos.findUserByEmail(body.email)) throw new HttpError(409, 'correo_existente', 'Ya existe una persona con ese correo');
    if (body.mentorId) {
      const mentor = await repos.getUser(body.mentorId);
      if (!mentor || mentor.rol !== 'mentora' || mentor.entityId !== admin.entityId) {
        throw new HttpError(400, 'mentora_invalida', 'La mentora debe ser de tu entidad');
      }
    }
    const usuario = await repos.createUser({ ...body, entityId: admin.entityId });
    await repos.markInvited(usuario.id, deps.now());
    if (usuario.rol === 'servidor') {
      const route = await repos.defaultRouteForEntity(admin.entityId, usuario.canal);
      if (route) {
        await repos.createEnrollment(usuario.id, route.id);
        await emitEvent(deps, req.log, { userId: usuario.id, entityId: usuario.entityId, tipo: 'ruta_asignada', payload: { routeId: route.id } });
      }
    }
    await emitEvent(deps, req.log, { userId: admin.id, entityId: admin.entityId, tipo: 'usuario_invitado', payload: { userId: usuario.id } });
    const invitacionEnviada = await deps.mailer.send(invitationMail(usuario.email, usuario.nombre, env.APP_URL));
    reply.code(201);
    return { usuario, invitacionEnviada };
  });

  app.get(endpoints.adminListUsers.path, { preHandler: requireRole('admin', 'enlace') }, async (req): Promise<AdminListUsersResponse> => {
    const admin = currentUser(req);
    const query = parseInput(AdminListUsersQuery, req.query);
    const entityId = await entityFromQuery(deps, admin, req.query);
    const rows = await repos.listUsers(entityId, query);
    const all = query.rol || query.q ? await repos.listUsers(entityId) : rows;
    const names = new Map(all.map((u) => [u.id, u.nombre]));
    const usuarios = await Promise.all(
      rows.map(async ({ ultimoIngresoEn, invitadoEn, ...u }) => {
        const ruta = u.rol === 'servidor' ? await loadMyRoute(deps, u.id) : null;
        const mentorName = u.mentorId ? names.get(u.mentorId) : undefined;
        return {
          ...u,
          avance: ruta?.avance ?? 0,
          ultimaActividad: ultimoIngresoEn ? ultimoIngresoEn.toISOString() : null,
          mentora: u.mentorId && mentorName ? { id: u.mentorId, nombre: mentorName } : null,
          estadoAcceso: accessState({ ultimoIngresoEn, invitadoEn, now: deps.now() }),
        };
      }),
    );
    return { usuarios };
  });

  // Reenviar la invitación a quien aún no ha entrado (renueva el plazo de 7 días).
  app.post(endpoints.adminResendInvitation.path, { preHandler: requireRole('admin', 'enlace') }, async (req): Promise<AdminResendInvitationResponse> => {
    const admin = currentUser(req);
    const { id } = req.params as { id: string };
    const usuario = await repos.getUser(id).catch(() => null);
    if (!usuario || usuario.entityId !== admin.entityId) throw new HttpError(404, 'usuario_no_encontrado', 'No encontramos a esa persona en tu entidad');
    const access = await repos.userAccess(id);
    if (access?.ultimoIngresoEn) throw new HttpError(409, 'ya_activo', 'Esta persona ya entró; no necesita invitación');
    const now = deps.now();
    await repos.markInvited(id, now);
    const invitacionEnviada = await deps.mailer.send(invitationMail(usuario.email, usuario.nombre, env.APP_URL));
    await emitEvent(deps, req.log, { userId: admin.id, entityId: admin.entityId, tipo: 'invitacion_reenviada', payload: { userId: id } });
    return { usuario, invitacionEnviada, estadoAcceso: accessState({ ultimoIngresoEn: null, invitadoEn: now, now }) };
  });
}
