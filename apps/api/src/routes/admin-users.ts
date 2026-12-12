import type { FastifyInstance } from 'fastify';
import {
  AdminCreateUserRequest,
  AdminListUsersQuery,
  endpoints,
  type AdminCreateUserResponse,
  type AdminListUsersResponse,
} from '@servigov/contracts';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { emitEvent } from '../services/eventos';
import { invitationMail } from '../services/mailer';
import { loadMyRoute } from './me';

/** Alta e invitación de servidores: solo admin, siempre dentro de su propia entidad. */
export async function adminUserRoutes(app: FastifyInstance, deps: AppDeps, env: Env) {
  const { repos } = deps;

  app.post(endpoints.adminCreateUser.path, { preHandler: requireRole('admin') }, async (req, reply): Promise<AdminCreateUserResponse> => {
    const admin = currentUser(req);
    const body = parseInput(AdminCreateUserRequest, req.body);
    if (await repos.findUserByEmail(body.email)) throw new HttpError(409, 'correo_existente', 'Ya existe una persona con ese correo');
    if (body.mentorId) {
      const mentor = await repos.getUser(body.mentorId);
      if (!mentor || mentor.rol !== 'mentora' || mentor.entityId !== admin.entityId) {
        throw new HttpError(400, 'mentora_invalida', 'La mentora debe ser de tu entidad');
      }
    }
    const usuario = await repos.createUser({ ...body, entityId: admin.entityId });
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

  app.get(endpoints.adminListUsers.path, { preHandler: requireRole('admin') }, async (req): Promise<AdminListUsersResponse> => {
    const admin = currentUser(req);
    const query = parseInput(AdminListUsersQuery, req.query);
    const rows = await repos.listUsers(admin.entityId, query);
    const all = query.rol || query.q ? await repos.listUsers(admin.entityId) : rows;
    const names = new Map(all.map((u) => [u.id, u.nombre]));
    const usuarios = await Promise.all(
      rows.map(async ({ ultimoIngresoEn, ...u }) => {
        const ruta = u.rol === 'servidor' ? await loadMyRoute(deps, u.id) : null;
        const mentorName = u.mentorId ? names.get(u.mentorId) : undefined;
        return {
          ...u,
          avance: ruta?.avance ?? 0,
          ultimaActividad: ultimoIngresoEn ? ultimoIngresoEn.toISOString() : null,
          mentora: u.mentorId && mentorName ? { id: u.mentorId, nombre: mentorName } : null,
        };
      }),
    );
    return { usuarios };
  });
}
