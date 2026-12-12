import type { FastifyInstance } from 'fastify';
import {
  AdminCaseFromTramiteRequest,
  AdminCasesQuery,
  AdminTramitesQuery,
  endpoints,
  type AdminCaseDraft,
  type AdminCaseDraftResponse,
  type AdminCasesResponse,
  type AdminTramitesResponse,
  type PersonRef,
  type Unit,
} from '@servigov/contracts';
import { aprobarBorrador, BorradorCaso, generarCasoDesdeFicha } from '@servigov/fuentes';
import type { CaseRow } from '@servigov/db';
import { caseDraftView } from '../domain/cases';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { entityFromQuery } from '../services/entity-scope';
import { emitEvent } from '../services/eventos';

/**
 * Casos desde trámites reales (Croma/SUIT): el generador propone un borrador y una persona de
 * contenido lo aprueba. Un borrador nunca aparece en la práctica (`routeContent` filtra).
 */
export async function adminCaseRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos, fuentes } = deps;

  const person = async (id: string | null): Promise<PersonRef | null> => {
    if (!id) return null;
    const u = await repos.getUser(id);
    return u ? { id: u.id, nombre: u.nombre } : null;
  };
  const view = async (row: CaseRow): Promise<AdminCaseDraft> =>
    caseDraftView({ row, creadoPor: await person(row.creadoPor), aprobadoPor: await person(row.aprobadoPor) });

  /**
   * Unidades de las rutas de la entidad (sin repetir, en el orden de cada ruta) con su título.
   * Si la entidad aún no tiene rutas, el catálogo completo: así D13 nunca busca por otro lado.
   */
  const entityUnits = async (entityId: string): Promise<Unit[]> => {
    const all = await repos.listUnits();
    const catalogo = new Map(all.map((u) => [u.id, u]));
    const ids = new Set<string>();
    for (const r of await repos.listRoutes(entityId)) for (const ru of await repos.routeUnits(r.id)) ids.add(ru.unitId);
    return ids.size ? [...ids].flatMap((id) => catalogo.get(id) ?? []) : all;
  };

  app.get(endpoints.adminTramites.path, { preHandler: requireRole('contenido', 'admin') }, async (req): Promise<AdminTramitesResponse> => {
    const { texto } = parseInput(AdminTramitesQuery, req.query);
    try {
      const r = await fuentes.buscarTramites({ texto });
      return { asOf: r.as_of, resultados: r.resultados.map((t) => ({ id: t.id, nombre: t.nombre, entidad: t.entidad.nombre, ejemplo: t.ejemplo })) };
    } catch (err) {
      req.log.warn({ err }, 'La fuente de trámites no respondió');
      throw new HttpError(502, 'fuente_no_disponible', 'No pudimos consultar los trámites ahora');
    }
  });

  app.get(endpoints.adminCases.path, { preHandler: requireRole('contenido', 'admin') }, async (req): Promise<AdminCasesResponse> => {
    const { estado } = parseInput(AdminCasesQuery, req.query);
    const entityId = await entityFromQuery(deps, currentUser(req), req.query);
    return { casos: await Promise.all((await repos.listSourcedCases(estado)).map(view)), unidades: await entityUnits(entityId) };
  });

  app.post(endpoints.adminCaseFromTramite.path, { preHandler: requireRole('contenido', 'admin') }, async (req, reply): Promise<AdminCaseDraftResponse> => {
    const user = currentUser(req);
    const body = parseInput(AdminCaseFromTramiteRequest, req.body);
    if (!(await repos.unitExists(body.unitId).catch(() => false))) throw new HttpError(400, 'unidad_invalida', 'Esa unidad no existe');
    let ficha;
    try {
      ficha = await fuentes.fichaTramite(body.tramiteId);
    } catch (err) {
      req.log.warn({ err }, 'La fuente de trámites no respondió');
      throw new HttpError(502, 'fuente_no_disponible', 'No pudimos traer la ficha del trámite ahora');
    }
    if (!ficha) throw new HttpError(404, 'tramite_no_encontrado', 'No encontramos ese trámite');
    const borrador = generarCasoDesdeFicha(ficha, { unitId: body.unitId, ...(body.canal ? { canal: body.canal } : {}) });
    if (await repos.getCaseRow(borrador.caso.id)) {
      throw new HttpError(409, 'caso_existente', 'Ya hay un caso de ese trámite', { caseId: borrador.caso.id });
    }
    const c = borrador.caso;
    const row = await repos.createDraftCase({
      id: c.id,
      unitId: body.unitId,
      titulo: c.titulo,
      personaSimulada: c.personaSimulada,
      situacion: c.situacion,
      objetivo: c.objetivo,
      vozId: c.vozId,
      borrador,
      creadoPor: user.id,
    });
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'caso_propuesto', payload: { caseId: c.id, fichaId: ficha.id, unitId: body.unitId } });
    reply.code(201);
    return { caso: await view(row) };
  });

  // La persona que valida: solo rol contenido (regla de `aprobarBorrador`).
  app.post(endpoints.adminApproveCase.path, { preHandler: requireRole('contenido') }, async (req): Promise<AdminCaseDraftResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const row = await repos.getCaseRow(id);
    if (!row || !row.borrador) throw new HttpError(404, 'caso_no_encontrado', 'No encontramos ese borrador');
    if (row.estado !== 'borrador') throw new HttpError(409, 'caso_ya_aprobado', 'Ese caso ya estaba aprobado');
    // Cuatro ojos: quien creó el borrador no lo aprueba.
    if (row.creadoPor === user.id) throw new HttpError(403, 'mismo_autor', 'Otra persona de contenido debe aprobar este caso');
    const aprobado = aprobarBorrador(BorradorCaso.parse(row.borrador), { id: user.id, rol: user.rol }, deps.now());
    const updated = await repos.approveCase(id, aprobado, user.id, deps.now());
    if (!updated) throw new HttpError(409, 'caso_ya_aprobado', 'Ese caso ya estaba aprobado');
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'caso_aprobado', payload: { caseId: id } });
    return { caso: await view(updated) };
  });
}
