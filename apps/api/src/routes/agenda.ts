import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  AGENDA_REGLA_TEXTO,
  agendaRegla,
  AgendaSemanaQuery,
  calendarioSemana,
  endpoints,
  EntidadSesionesQuery,
  fechaDeBogota,
  inicioSesion,
  lunesDe,
  resumirSesiones,
  SESIONES_REQUERIDAS,
  SesionRequest,
  siguienteNumero,
  sumarDiasFecha,
  type AgendaRuleCode,
  type EntidadSesionesResponse,
  type MisSesionesResponse,
  type AgendaSemanaResponse,
  type ServidorSesiones,
  type SesionAgenda,
  type SesionResponse,
} from '@servigov/contracts';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { AgendaConflictoError, crearAgenda, type AgendaProvider, type Persona } from '../services/agenda';
import { festivos } from '../services/programa';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS: Record<AgendaRuleCode, number> = {
  franja_invalida: 400,
  dia_no_habil: 400,
  en_el_pasado: 409,
  mismo_dia: 409,
  fuera_de_orden: 409,
  sin_cupo: 409,
  ya_completo: 409,
  no_encontrada: 404,
  sesion_pasada: 409,
};

const fail = (code: AgendaRuleCode): never => {
  throw new HttpError(STATUS[code], code, AGENDA_REGLA_TEXTO[code]);
};

/**
 * Agenda de las 3 sesiones de formación (1,5 h, 7:00–16:30, lunes a viernes). El servidor agenda,
 * reprograma y cancela las suyas; el enlace ve las de su entidad y el admin las de todas.
 * Las reglas son de `@servigov/contracts`; el proveedor (local o externo) guarda y cuenta cupos.
 */
export async function agendaRoutes(app: FastifyInstance, deps: AppDeps, env: Env) {
  const agenda: AgendaProvider = deps.agenda ?? crearAgenda(env, deps.repos, deps.now, (o, m) => app.log.warn(o, m));
  const fest = festivos();

  const persona = (req: FastifyRequest): Persona => {
    const u = currentUser(req);
    return { userId: u.id, entityId: u.entityId, nombre: u.nombre, email: u.email };
  };

  const ocupadosEn = async (fecha: string, hora: string): Promise<number> =>
    (await agenda.disponibilidad(fecha, fecha)).find((f) => f.fecha === fecha && f.hora === hora)?.ocupados ?? 0;

  /** Una sesión de la persona que llama, aún por venir; si no, 404 (de otra persona también) o 409 (ya pasó). */
  const propia = async (req: FastifyRequest): Promise<{ sesion: SesionAgenda; otras: SesionAgenda[] }> => {
    const { id } = req.params as { id: string };
    const todas = await agenda.listarPorServidor(currentUser(req).id);
    const sesion = UUID.test(id) ? todas.find((s) => s.id === id) : undefined;
    if (!sesion) return fail('no_encontrada');
    if (inicioSesion(sesion.fecha, sesion.hora).getTime() <= deps.now().getTime()) fail('sesion_pasada');
    return { sesion: sesion!, otras: todas.filter((s) => s.id !== id) };
  };

  const traducir = async <T>(p: Promise<T>): Promise<T> => {
    try {
      return await p;
    } catch (e) {
      if (e instanceof AgendaConflictoError) return fail(e.code);
      throw e;
    }
  };

  app.get(endpoints.agendaSemana.path, { preHandler: requireRole('servidor') }, async (req): Promise<AgendaSemanaResponse> => {
    const q = parseInput(AgendaSemanaQuery, req.query);
    const ahora = deps.now();
    const hoy = fechaDeBogota(ahora);
    const lunes = lunesDe(q.desde ?? hoy);
    const ocupacion = new Map((await agenda.disponibilidad(lunes, sumarDiasFecha(lunes, 4))).map((f) => [`${f.fecha}|${f.hora}`, f.ocupados]));
    return {
      hoy,
      lunes,
      requeridas: SESIONES_REQUERIDAS,
      dias: calendarioSemana({ desde: lunes, ahora, festivos: fest, ocupados: (f, h) => ocupacion.get(`${f}|${h}`) ?? 0, capacidad: agenda.capacidad }),
    };
  });

  app.get(endpoints.mySessions.path, { preHandler: requireRole('servidor') }, async (req): Promise<MisSesionesResponse> => ({
    sesiones: await agenda.listarPorServidor(currentUser(req).id),
    requeridas: SESIONES_REQUERIDAS,
  }));

  app.post(endpoints.bookSession.path, { preHandler: requireRole('servidor') }, async (req, reply): Promise<SesionResponse> => {
    const body = parseInput(SesionRequest, req.body);
    const propias = await agenda.listarPorServidor(currentUser(req).id);
    const numero = siguienteNumero(propias);
    if (numero === null) return fail('ya_completo');
    const rule = agendaRegla({ ...body, numero, propias, festivos: fest, ahora: deps.now(), ocupados: await ocupadosEn(body.fecha, body.hora), capacidad: agenda.capacidad });
    if (rule) fail(rule);
    const sesion = await traducir(agenda.reservar(persona(req), { numero, ...body }));
    reply.code(201);
    return { sesion };
  });

  app.put(endpoints.rescheduleSession.path, { preHandler: requireRole('servidor') }, async (req): Promise<SesionResponse> => {
    const body = parseInput(SesionRequest, req.body);
    const { sesion, otras } = await propia(req);
    const misma = sesion.fecha === body.fecha && sesion.hora === body.hora;
    const ocupados = (await ocupadosEn(body.fecha, body.hora)) - (misma ? 1 : 0);
    const rule = agendaRegla({ ...body, numero: sesion.numero, propias: otras, festivos: fest, ahora: deps.now(), ocupados, capacidad: agenda.capacidad });
    if (rule) fail(rule);
    return { sesion: await traducir(agenda.reprogramar(persona(req), sesion, body)) };
  });

  app.post(endpoints.cancelSession.path, { preHandler: requireRole('servidor') }, async (req): Promise<SesionResponse> => {
    const { sesion } = await propia(req);
    return { sesion: await traducir(agenda.cancelar(persona(req), sesion)) };
  });

  // Enlace: su entidad. Admin: todas (o una con ?entityId=). Otro rol, 403.
  app.get(endpoints.entitySessions.path, { preHandler: requireRole('enlace', 'admin') }, async (req): Promise<EntidadSesionesResponse> => {
    const user = currentUser(req);
    const q = parseInput(EntidadSesionesQuery, req.query);
    let entityId: string | null;
    if (user.rol === 'admin') entityId = q.entityId ?? null;
    else if (!q.entityId || q.entityId === user.entityId) entityId = user.entityId;
    else throw new HttpError(403, 'otra_entidad', 'Solo el equipo del programa consulta otras entidades');
    if (entityId && !UUID.test(entityId)) throw new HttpError(404, 'entidad_no_encontrada', 'No encontramos esa entidad');

    const [personas, sesiones] = await Promise.all([deps.repos.agendaServidores(entityId), agenda.listarPorEntidad(entityId)]);
    const porPersona = new Map<string, SesionAgenda[]>();
    for (const s of sesiones) porPersona.set(s.userId, [...(porPersona.get(s.userId) ?? []), s]);
    const servidores: ServidorSesiones[] = personas.map((p) => ({
      ...p,
      sesiones: (porPersona.get(p.id) ?? []).sort((a, b) => a.numero - b.numero).map((s) => ({ numero: s.numero, fecha: s.fecha, hora: s.hora })),
    }));
    const entidades = user.rol === 'admin' ? [...new Map((await deps.repos.agendaServidores(null)).map((p) => [p.entityId, { id: p.entityId, nombre: p.entidad }])).values()] : [];
    return { entityId, ...resumirSesiones(servidores), servidores, entidades };
  });
}
