import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import {
  endpoints,
  ReportCreateRequest,
  ReportsQuery,
  ReportTriage,
  ReportUpdateRequest,
  XP_REGLAS,
  type AdminCaseDraftResponse,
  type CaseFromReportDraft,
  type PersonRef,
  type ReportResponse,
  type ReportsResponse,
} from '@servigov/contracts';
import { borradorDeterminista, problemasDelBorrador, riesgoPorReglas, taparNombres, tramosTapados, triageDeterminista } from '@servigov/ai';
import type { ReportRow } from '@servigov/db';
import { caseDraftView } from '../domain/cases';
import { redactarDatos } from '../domain/redaccion';
import { borradorDesdeReporte, fechaBogota, ordenarBandeja, reportView } from '../domain/reportes';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { emitEvent } from '../services/eventos';

/*
 * «Me pasó esto». Orden al crear: reglas en código (cédulas, teléfonos, correos, placas) →
 * IA (triage + nombres) → se guarda SOLO el texto redactado. La IA solo sugiere; si falla o
 * devuelve algo que no cuadra, el reporte se guarda igual, sin sugerencia y con los nombres
 * tapados por reglas. Bandeja: contenido y admin, todas las entidades.
 */

/** Tope para la IA: un reporte nunca espera más que esto. */
export const REPORT_AI_TIMEOUT_MS = 15_000;

const conTope = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('tiempo_agotado')), ms);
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

/** Nunca se registra el texto del reporte: solo el tipo de error. */
const avisoIa = (log: FastifyBaseLogger, etapa: string, err: unknown) =>
  log.warn({ etapa, error: err instanceof Error ? err.name : typeof err }, 'La IA de reportes no respondió bien; se sigue sin ella');

export async function reportRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos } = deps;

  const person = async (id: string | null): Promise<PersonRef | null> => {
    if (!id) return null;
    const u = await repos.getUser(id);
    return u ? { id: u.id, nombre: u.nombre } : null;
  };
  // El autor ni se consulta si la persona no quiso mostrar su nombre.
  const view = async (row: ReportRow) => reportView(row, row.mostrarNombre ? await person(row.userId) : null, await person(row.atendidoPor));

  /** Triage de la IA sobre el texto ya limpio por reglas. null si falla o no cuadra. */
  const triageIa = async (limpio: string, log: FastifyBaseLogger) => {
    try {
      const r = await conTope(deps.ai.reportes.triage({ texto: limpio }), REPORT_AI_TIMEOUT_MS);
      // La API no confía en la implementación: el texto debe ser el mismo con nombres tapados.
      const tramos = tramosTapados(limpio, r.textoRedactado);
      if (!tramos.ok) throw new Error(tramos.error.split(':')[0]);
      const triage = ReportTriage.safeParse({ ...r.triage, resumen: taparNombres(redactarDatos(r.triage.resumen)).slice(0, 300) });
      if (!triage.success) throw new Error('triage_invalido');
      return { texto: r.textoRedactado, triage: triage.data };
    } catch (err) {
      avisoIa(log, 'triage', err);
      return null;
    }
  };

  app.post(endpoints.createReport.path, { preHandler: requireRole() }, async (req, reply): Promise<ReportResponse> => {
    const user = currentUser(req);
    const body = parseInput(ReportCreateRequest, req.body);
    if (body.puntoId && !(await repos.puntoExists(body.puntoId))) throw new HttpError(400, 'punto_invalido', 'Ese punto de atención no existe');

    const limpio = redactarDatos(body.texto);
    const ia = await triageIa(limpio, req.log);
    // Red de seguridad: las reglas se aplican otra vez sobre lo que vuelva de la IA.
    const textoRedactado = taparNombres(redactarDatos(ia?.texto ?? limpio));
    const now = deps.now();
    const row = await repos.createReport({
      entityId: user.entityId,
      userId: user.id,
      mostrarNombre: body.mostrarNombre,
      textoRedactado,
      modo: body.modo,
      canal: body.canal ?? null,
      puntoId: body.puntoId ?? null,
      triage: ia?.triage ?? null,
      creadoEn: now,
    });

    // XP: máximo una vez al día (fecha de Bogotá). El resto de la gamificación es de otro frente.
    await repos.reportXpOnce(user.id, XP_REGLAS.reporte_enviado, fechaBogota(now));
    await emitEvent(deps, req.log, {
      userId: user.id,
      entityId: user.entityId,
      tipo: 'reporte_enviado',
      payload: { reportId: row.id, categoria: ia?.triage.categoria ?? null, riesgo: ia?.triage.riesgo ?? riesgoPorReglas(textoRedactado) },
    });
    reply.code(201);
    return { reporte: await view(row) };
  });

  app.get(endpoints.myReports.path, { preHandler: requireRole() }, async (req): Promise<ReportsResponse> => {
    const rows = await repos.listReportsByUser(currentUser(req).id);
    return { reportes: await Promise.all(rows.map(view)) };
  });

  app.get(endpoints.contentReports.path, { preHandler: requireRole('contenido', 'admin') }, async (req): Promise<ReportsResponse> => {
    const { estado } = parseInput(ReportsQuery, req.query);
    const rows = await repos.listReports(estado);
    return { reportes: ordenarBandeja(await Promise.all(rows.map(view))) };
  });

  const reporteO404 = async (id: string) => {
    const row = await repos.getReportRow(id);
    if (!row) throw new HttpError(404, 'reporte_no_encontrado', 'No encontramos ese reporte');
    return row;
  };

  app.post(endpoints.updateReport.path, { preHandler: requireRole('contenido', 'admin') }, async (req): Promise<ReportResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const body = parseInput(ReportUpdateRequest, req.body);
    if (body.estado === 'respondido' && !body.respuesta) throw new HttpError(400, 'respuesta_requerida', 'Escribe la respuesta para la persona');
    const row = await reporteO404(id);
    const conflicto = () => new HttpError(409, 'reporte_convertido', 'Ese reporte ya es un caso de práctica', { caseId: row.caseId });
    if (row.caseId) throw conflicto();
    const updated = await repos.updateReportState(id, { estado: body.estado, respuesta: body.respuesta ?? row.respuesta, atendidoPor: user.id });
    if (!updated) throw conflicto();
    return { reporte: await view(updated) };
  });

  app.post(endpoints.reportToCase.path, { preHandler: requireRole('contenido', 'admin') }, async (req, reply): Promise<AdminCaseDraftResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const row = await reporteO404(id);
    const yaConvertido = (caseId: string | null) => new HttpError(409, 'reporte_ya_convertido', 'Ese reporte ya tiene un caso', { caseId });
    if (row.caseId) throw yaConvertido(row.caseId);

    // Sin sugerencia guardada (la IA había fallado): reglas deterministas, sin volver a llamar a la IA.
    const triage = row.triage ?? triageDeterminista(row.textoRedactado);
    let draft: CaseFromReportDraft;
    let propuestoPor: 'ia' | 'generador' = 'ia';
    try {
      draft = await conTope(deps.ai.reportes.draftCase({ textoRedactado: row.textoRedactado, triage }), REPORT_AI_TIMEOUT_MS);
      if (problemasDelBorrador(draft).length > 0) throw new Error('borrador_con_datos');
    } catch (err) {
      avisoIa(req.log, 'borrador', err);
      draft = borradorDeterminista({ textoRedactado: row.textoRedactado, triage });
      propuestoPor = 'generador';
    }

    const unitId = await repos.unitIdForSkill(triage.habilidad);
    if (!unitId) throw new HttpError(409, 'sin_unidades', 'No hay unidades para asignar el caso');
    const entidad = (await repos.getEntity(row.entityId))?.nombre ?? 'entidad';
    const borrador = borradorDesdeReporte({ reportId: row.id, creadoEn: row.creadoEn, canal: row.canal, entidad, unitId, triage, draft, propuestoPor });
    const c = borrador.caso;
    let r;
    try {
      r = await repos.convertReportToCase({
        reportId: row.id,
        atendidoPor: user.id,
        caso: { id: c.id, unitId, titulo: c.titulo, personaSimulada: c.personaSimulada, situacion: c.situacion, objetivo: c.objetivo, vozId: c.vozId, borrador, creadoPor: user.id },
      });
    } catch (err) {
      // Dos conversiones a la vez: el id del caso es único por reporte.
      if (await repos.getCaseRow(c.id)) throw yaConvertido(c.id);
      throw err;
    }
    if (!r) throw yaConvertido((await repos.getReportRow(row.id))?.caseId ?? null);

    // El evento va con quien reportó (y su entidad), como `reporte_enviado`: el tablero cuenta por entidad.
    await emitEvent(deps, req.log, { userId: row.userId, entityId: row.entityId, tipo: 'reporte_convertido', payload: { reportId: row.id, caseId: c.id } });
    reply.code(201);
    return { caso: caseDraftView({ row: r.caso, creadoPor: await person(user.id), aprobadoPor: null }) };
  });
}
