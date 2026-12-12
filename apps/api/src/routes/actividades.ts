import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  ActivityFields,
  ActivityProposalRequest,
  ActivityReviewRequest,
  ActivityUpdateRequest,
  endpoints,
  XP_REGLAS,
  type Activity,
  type ActivityProposerInput,
  type ActivitiesResponse,
  type ActivityResponse,
} from '@servigov/contracts';
import { attendCheck, editCheck, manualDraft, pendingFields, reviewCheck, submitCheck, type ActivityRuleCode } from '../domain/activity';
import type { StoredEvent } from '../domain/analytics';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { copyToAnalytics, emitEvent, recordEvent } from '../services/eventos';

/** Si la IA no responde en este tiempo, el enlace arma el borrador a mano. */
export const ACTIVITY_AI_TIMEOUT_MS = 20_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RULE_HTTP: Record<ActivityRuleCode, [number, string]> = {
  solo_autor: [403, 'Solo quien creó la actividad puede cambiarla'],
  no_editable: [409, 'La actividad ya no está en borrador'],
  campos_por_completar: [409, 'Completa los campos pendientes antes de enviarla'],
  sin_permiso: [403, 'Tu rol no tiene acceso a esta acción'],
  mismo_autor: [403, 'Una actividad la aprueba una persona distinta a quien la creó'],
  no_revisable: [409, 'La actividad no está en revisión'],
  no_encontrada: [404, 'No encontramos esa actividad'],
};

const fail = (code: ActivityRuleCode, details?: unknown): never => {
  const [status, message] = RULE_HTTP[code];
  throw new HttpError(status, code, message, details);
};

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Sin respuesta en ${ms} ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });

/**
 * Actividades propias por entidad (specs §Programa punto 4).
 * - Enlace: propone (la IA arma el borrador; si falla, lo arma a mano), edita y envía las suyas.
 * - Contenido o admin: aprueban o rechazan (con motivo) lo que está en revisión; nunca lo propio.
 * - Servidor: ve las aprobadas de su entidad y marca asistencia una vez (XP `actividad_asistida`).
 */
export async function activityRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos } = deps;

  const load = async (req: FastifyRequest): Promise<Activity> => {
    const { id } = req.params as { id: string };
    const a = UUID.test(id) ? await repos.getActivity(id) : null;
    if (!a) fail('no_encontrada');
    return a!;
  };

  /** Del enlace: otra entidad no existe para él. */
  const loadOwnEntity = async (req: FastifyRequest): Promise<Activity> => {
    const a = await load(req);
    if (a.entityId !== currentUser(req).entityId) fail('no_encontrada');
    return a;
  };

  const reload = async (id: string): Promise<ActivityResponse> => ({ actividad: (await repos.getActivity(id))! });

  app.post(endpoints.proposeActivity.path, { preHandler: requireRole('enlace') }, async (req, reply): Promise<ActivityResponse> => {
    const user = currentUser(req);
    const body = parseInput(ActivityProposalRequest, req.body);
    const entidad = (await repos.getEntity(user.entityId))?.nombre ?? 'Entidad';
    const input: ActivityProposerInput = {
      idea: body.idea,
      entidad,
      ...(body.habilidad ? { habilidad: body.habilidad } : {}),
      ...(body.duracionMin ? { duracionMin: body.duracionMin } : {}),
      ...(body.lugar ? { lugar: body.lugar } : {}),
      ...(body.fecha ? { fecha: body.fecha } : {}),
    };
    let campos: ActivityFields;
    let propuestaIa = true;
    try {
      // No se confía en la implementación: se vuelve a validar.
      campos = ActivityFields.parse(await withTimeout(deps.ai.actividades.propose(input), ACTIVITY_AI_TIMEOUT_MS));
    } catch (err) {
      // Sin la idea en el registro: solo que falló.
      req.log.warn({ err: err instanceof Error ? err.message : 'error' }, 'La IA no armó la actividad; borrador a mano');
      campos = manualDraft(body);
      propuestaIa = false;
    }
    const actividad = await repos.createActivity({ entityId: user.entityId, autorId: user.id, idea: body.idea, campos, propuestaIa, now: deps.now() });
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'actividad_propuesta', payload: { activityId: actividad.id, propuestaIa } });
    reply.code(201);
    return { actividad };
  });

  app.get(endpoints.entityActivities.path, { preHandler: requireRole('enlace') }, async (req): Promise<ActivitiesResponse> => ({
    actividades: await repos.listActivities({ entityId: currentUser(req).entityId }),
  }));

  app.put(endpoints.updateActivity.path, { preHandler: requireRole('enlace') }, async (req): Promise<ActivityResponse> => {
    const user = currentUser(req);
    const a = await loadOwnEntity(req);
    const body = parseInput(ActivityUpdateRequest, req.body);
    const rule = editCheck(a, user.id);
    if (rule) fail(rule);
    const cambios = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    const campos = parseInput(ActivityFields, { ...pickFields(a), ...cambios });
    if (!(await repos.updateActivityFields(a.id, campos, 'borrador'))) fail('no_editable');
    return reload(a.id);
  });

  app.post(endpoints.submitActivity.path, { preHandler: requireRole('enlace') }, async (req): Promise<ActivityResponse> => {
    const user = currentUser(req);
    const a = await loadOwnEntity(req);
    const rule = submitCheck(a, user.id);
    if (rule) fail(rule, rule === 'campos_por_completar' ? { campos: pendingFields(a) } : undefined);
    if (!(await repos.setActivityState(repos.db, a.id, 'borrador', 'en_revision'))) fail('no_editable');
    await emitEvent(deps, req.log, { userId: user.id, entityId: a.entityId, tipo: 'actividad_enviada', payload: { activityId: a.id } });
    return reload(a.id);
  });

  // Bandeja de revisión: todas las entidades (contenido y admin son del programa), sin las propias.
  app.get(endpoints.pendingActivities.path, { preHandler: requireRole('contenido', 'admin') }, async (req): Promise<ActivitiesResponse> => ({
    actividades: await repos.listActivities({ estados: ['en_revision'], excluirAutor: currentUser(req).id }),
  }));

  app.post(endpoints.reviewActivity.path, { preHandler: requireRole('contenido', 'admin') }, async (req): Promise<ActivityResponse> => {
    const reviewer = currentUser(req);
    const a = await load(req);
    const body = parseInput(ActivityReviewRequest, req.body);
    const rule = reviewCheck(a, reviewer);
    if (rule) fail(rule);
    const aprueba = body.decision === 'aprueba';
    const events: StoredEvent[] = [];
    await repos.transaction(async (tx) => {
      const moved = await repos.setActivityState(tx, a.id, 'en_revision', aprueba ? 'aprobada' : 'rechazada', {
        revisadaPor: reviewer.id,
        revisadaEn: deps.now(),
        motivoRechazo: aprueba ? null : (body.motivo ?? null),
      });
      if (!moved) fail('no_revisable');
      // El evento es del autor (y su entidad), como `practica_validada` es del servidor.
      events.push(
        await recordEvent(deps, tx, {
          userId: a.autor.id,
          entityId: a.entityId,
          tipo: aprueba ? 'actividad_aprobada' : 'actividad_rechazada',
          payload: { activityId: a.id, revisadaPor: reviewer.id },
        }),
      );
    });
    await copyToAnalytics(deps, req.log, events);
    return reload(a.id);
  });

  app.get(endpoints.myActivities.path, { preHandler: requireRole('servidor') }, async (req): Promise<ActivitiesResponse> => ({
    actividades: await repos.listActivities({ entityId: currentUser(req).entityId, estados: ['aprobada'] }),
  }));

  app.post(endpoints.attendActivity.path, { preHandler: requireRole('servidor') }, async (req): Promise<ActivityResponse> => {
    const user = currentUser(req);
    const a = await load(req);
    const rule = attendCheck(a, user);
    if (rule) fail(rule);
    const now = deps.now();
    const events: StoredEvent[] = [];
    await repos.transaction(async (tx) => {
      if (!(await repos.addAttendance(tx, a.id, user.id, now))) throw new HttpError(409, 'ya_asistio', 'Ya marcaste tu asistencia a esta actividad');
      await repos.addXpEntry(tx, { userId: user.id, motivo: 'actividad_asistida', xp: XP_REGLAS.actividad_asistida, refId: a.id, now });
      events.push(await recordEvent(deps, tx, { userId: user.id, entityId: user.entityId, tipo: 'actividad_asistida', payload: { activityId: a.id } }));
    });
    await copyToAnalytics(deps, req.log, events);
    return reload(a.id);
  });
}

const pickFields = (a: Activity): ActivityFields => ({
  titulo: a.titulo,
  objetivo: a.objetivo,
  habilidad: a.habilidad,
  duracionMin: a.duracionMin,
  fecha: a.fecha,
  lugar: a.lugar,
  pasos: a.pasos,
  materiales: a.materiales,
  comoSeMide: a.comoSeMide,
});
