import type { FastifyInstance } from 'fastify';
import {
  BADGE_NOMBRE,
  endpoints,
  ReminderPrefs,
  RepasoAnswerRequest,
  SessionRateRequest,
  SessionStartRequest,
  VIGENCIA_CERTIFICADO_MESES,
  type Badge,
  type MyProgressResponse,
  type OkResponse,
  type PuntosResponse,
  type Repaso,
  type RepasoAnswerResponse,
  type Streak,
} from '@servigov/contracts';
import type { StoredEvent } from '../domain/analytics';
import { fechaBogota, finDiaBogota } from '../domain/calendario';
import { nivelGeneral } from '../domain/habilidades';
import { calcularRacha } from '../domain/racha';
import { calificarRepaso, duracionRepaso, preguntasDeRepaso } from '../domain/repaso';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { copyToAnalytics, emitEvent, recordEvent } from '../services/eventos';
import { festivos, MOTIVOS_RACHA, otorgarXp, sincronizarPrograma, type EstadoPrograma } from '../services/programa';

/** Vigencia del certificado y de la insignia: emitido + 12 meses (filas viejas sin `vence_en` también). */
export function vigencia(c: { emitidoEn: Date; venceEn: Date | null }, now: Date) {
  const vence = c.venceEn ?? venceDesde(c.emitidoEn);
  return { venceEn: vence.toISOString(), vigente: now < vence };
}
export function venceDesde(emitidoEn: Date): Date {
  const d = new Date(emitidoEn);
  d.setUTCMonth(d.getUTCMonth() + VIGENCIA_CERTIFICADO_MESES);
  return d;
}

/**
 * Programa «Cuidadores de la Confianza»: progreso (XP, nivel, racha, habilidades, insignia,
 * repasos), recordatorio, repasos, sesiones y puntos de atención. XP y racha miden práctica:
 * nunca son la nota. Sin ranking entre personas.
 */
export async function programaRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos } = deps;

  const racha = async (userId: string): Promise<Streak> => calcularRacha(await repos.xpDates(userId, MOTIVOS_RACHA), deps.now(), festivos());

  async function repasosHoy(userId: string, estado: EstadoPrograma): Promise<Repaso[]> {
    const rows = await repos.repasosPendientes(userId, finDiaBogota(fechaBogota(deps.now())));
    return rows.flatMap(({ r, titulo, habilidad }) => {
      const lecciones = estado.content.find((u) => u.unidad.id === r.unitId)?.lecciones ?? [];
      const preguntas = preguntasDeRepaso(lecciones);
      if (preguntas.length === 0) return [];
      return [
        {
          id: r.id,
          unitId: r.unitId,
          titulo,
          habilidad,
          venceEn: r.venceEn.toISOString(),
          duracionMin: duracionRepaso(preguntas.length),
          preguntas: preguntas.map(({ id, enunciado, opciones }) => ({ id, enunciado, opciones })),
        },
      ];
    });
  }

  app.get(endpoints.myProgress.path, { preHandler: requireRole() }, async (req): Promise<MyProgressResponse> => {
    const user = currentUser(req);
    const estado = await sincronizarPrograma(deps, req.log, user);
    const [xp, recientes, streak, recordatorio, cert, hoy] = await Promise.all([
      repos.xpTotal(user.id),
      repos.xpRecent(user.id, 10),
      racha(user.id),
      repos.getReminderPrefs(user.id),
      repos.latestCertificate(user.id),
      repasosHoy(user.id, estado),
    ]);
    // La insignia sale solo del certificado (validado por una persona) y vence con él.
    const insignia: Badge | null = cert
      ? { nombre: BADGE_NOMBRE, certificateId: cert.id, codigo: cert.codigo ?? cert.id, emitidaEn: cert.emitidoEn.toISOString(), ...vigencia(cert, deps.now()) }
      : null;
    return {
      xp,
      nivelGeneral: nivelGeneral(xp),
      racha: streak,
      habilidades: estado.progreso.habilidades,
      insignia,
      repasosHoy: hoy,
      recordatorio,
      xpReciente: recientes.map((x) => ({ motivo: x.motivo, xp: x.xp, en: x.creadoEn.toISOString() })),
    };
  });

  app.put(endpoints.updateReminder.path, { preHandler: requireRole() }, async (req): Promise<ReminderPrefs> => {
    const body = parseInput(ReminderPrefs, req.body);
    return repos.saveReminderPrefs(currentUser(req).id, { ...body, dias: [...new Set(body.dias)].sort() });
  });

  app.post(endpoints.answerRepaso.path, { preHandler: requireRole() }, async (req): Promise<RepasoAnswerResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const body = parseInput(RepasoAnswerRequest, req.body);
    const repaso = await repos.getRepaso(id).catch(() => null);
    if (!repaso || repaso.userId !== user.id) throw new HttpError(404, 'repaso_no_encontrado', 'No encontramos ese repaso');
    if (repaso.venceEn >= finDiaBogota(fechaBogota(deps.now()))) throw new HttpError(409, 'repaso_no_disponible', 'Este repaso todavía no toca');
    const active = await repos.activeEnrollment(user.id);
    const lecciones = active ? ((await repos.routeContent(active.route.id)).find((u) => u.unidad.id === repaso.unitId)?.lecciones ?? []) : [];
    const preguntas = preguntasDeRepaso(lecciones);
    if (preguntas.length === 0) throw new HttpError(409, 'repaso_sin_preguntas', 'Este repaso no tiene preguntas');
    const resultado = calificarRepaso(preguntas, body.respuestas);

    // Cuenta para la racha y da XP una sola vez (la primera vez que se completa).
    const events: StoredEvent[] = [];
    const xpGanada = await repos.transaction(async (tx) => {
      const primera = await repos.completeRepaso(tx, id, { aciertos: resultado.aciertos, total: resultado.total, hechoEn: deps.now() });
      if (!primera) return 0;
      events.push(
        await recordEvent(deps, tx, { userId: user.id, entityId: user.entityId, tipo: 'repaso_completado', payload: { unitId: repaso.unitId, aciertos: resultado.aciertos, total: resultado.total } }),
      );
      return otorgarXp(deps, tx, user.id, 'repaso_completado', id);
    });
    await copyToAnalytics(deps, req.log, events);
    return { ...resultado, xpGanada, racha: await racha(user.id) };
  });

  app.post(endpoints.startSession.path, { preHandler: requireRole() }, async (req): Promise<OkResponse> => {
    const user = currentUser(req);
    const body = parseInput(SessionStartRequest, req.body);
    const nueva = await repos.startSession({ id: body.sesionId, userId: user.id, tipo: body.tipo, dispositivo: body.dispositivo, refId: body.refId ?? null, iniciadaEn: deps.now() });
    if (nueva) {
      await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'sesion_iniciada', payload: { sesionId: body.sesionId, tipo: body.tipo, dispositivo: body.dispositivo } });
    } else if ((await repos.getSession(body.sesionId))?.userId !== user.id) {
      throw new HttpError(409, 'sesion_existente', 'Ese id de sesión ya existe');
    }
    return { ok: true };
  });

  app.post(endpoints.rateSession.path, { preHandler: requireRole() }, async (req): Promise<OkResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const body = parseInput(SessionRateRequest, req.body);
    const sesion = await repos.getSession(id);
    if (!sesion || sesion.userId !== user.id) throw new HttpError(404, 'sesion_no_encontrada', 'No encontramos esa sesión');
    // La primera calificación queda (la satisfacción no se cuenta dos veces).
    if (await repos.rateSession(id, user.id, body.puntaje)) {
      await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'sesion_calificada', payload: { sesionId: id, tipo: sesion.tipo, puntaje: body.puntaje } });
    }
    return { ok: true };
  });

  app.get(endpoints.puntos.path, { preHandler: requireRole() }, async (): Promise<PuntosResponse> => ({ puntos: await repos.listPuntos() }));
}
