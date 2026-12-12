import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type {
  AiEvaluation,
  Attempt,
  AttemptState,
  Case,
  Channel,
  ChatMessage,
  Entity,
  HumanReview,
  Lesson,
  Mode,
  Role,
  Route,
  RouteUnit,
  Unit,
  User,
} from '@servigov/contracts';
import { createActivityRepos } from './actividades';
import { createAgendaRepos } from './agenda';
import type { Db, Executor } from './client';
import { createProgramaRepos } from './repos-programa';
import * as s from './schema';
import { createReportRepos } from './repos-reportes';

/*
 * Repositorios: única puerta de la API a la base. Devuelven las formas de
 * `@servigov/contracts` (camelCase, fechas ISO) y no contienen reglas de negocio.
 */

const iso = (d: Date) => d.toISOString();

export const toEntity = (r: typeof s.entities.$inferSelect): Entity => ({
  id: r.id,
  nombre: r.nombre,
  codigoSigep: r.codigoSigep,
});

export const toUser = (r: typeof s.users.$inferSelect): User => ({
  id: r.id,
  entityId: r.entityId,
  email: r.email,
  nombre: r.nombre,
  rol: r.rol,
  canal: r.canal,
  mentorId: r.mentorId,
});

export const toRoute = (r: typeof s.routes.$inferSelect): Route => ({
  id: r.id,
  entityId: r.entityId,
  nombre: r.nombre,
  canal: r.canal,
  diagnosticoActivo: r.diagnosticoActivo,
  umbral: r.umbral,
});

export const toUnit = (r: typeof s.units.$inferSelect): Unit => ({
  id: r.id,
  titulo: r.titulo,
  criterioPrincipal: r.criterioPrincipal,
  orden: r.orden,
  habilidad: r.habilidad,
  nivel: r.nivel,
});

export const toLesson = (r: typeof s.lessons.$inferSelect): Lesson => ({
  id: r.id,
  unitId: r.unitId,
  tipo: r.tipo,
  titulo: r.titulo,
  contenido: r.contenido,
});

export const toCase = (r: typeof s.cases.$inferSelect): Case => ({
  id: r.id,
  unitId: r.unitId,
  titulo: r.titulo,
  personaSimulada: r.personaSimulada,
  situacion: r.situacion,
  objetivo: r.objetivo,
  vozId: r.vozId,
});

export type AttemptRow = typeof s.attempts.$inferSelect;
export type DiagnosticRow = typeof s.diagnostics.$inferSelect;
export type CertificateRow = typeof s.certificates.$inferSelect;
export type CaseRow = typeof s.cases.$inferSelect;

export const toAttempt = (r: AttemptRow): Attempt => ({
  id: r.id,
  userId: r.userId,
  lessonId: r.lessonId,
  caseId: r.caseId,
  modo: r.modo,
  transcripcion: r.transcripcion,
  audioUrl: r.audioUrl,
  estado: r.estado,
  creadoEn: iso(r.creadoEn),
});

export const toHumanReview = (r: typeof s.humanReviews.$inferSelect): HumanReview => ({
  attemptId: r.attemptId,
  mentorId: r.mentorId,
  decision: r.decision,
  puntajesFinales: r.puntajesFinales,
  totalFinal: r.totalFinal,
  motivo: r.motivo,
  comentario: r.comentario,
  plan: r.plan,
  revisadoEn: iso(r.revisadoEn),
});

export interface StoredEvaluation {
  attemptId: string;
  evaluacion: AiEvaluation;
  modelo: string;
  versionRubrica: string;
  creadoEn: string;
}

const toStoredEvaluation = (r: typeof s.aiEvaluations.$inferSelect): StoredEvaluation => ({
  attemptId: r.attemptId,
  evaluacion: r.evaluacion,
  modelo: r.modelo,
  versionRubrica: r.versionRubrica,
  creadoEn: iso(r.creadoEn),
});

/** Un intento de la persona con su propuesta y su revisión (para ruta, bandeja y certificado). */
export interface AttemptSummary {
  attempt: Attempt;
  unitId: string | null;
  banderasSistema: s.AttemptSystemFlag[];
  evaluacion: AiEvaluation | null;
  revision: HumanReview | null;
}

export interface PendingReviewRow {
  attempt: Attempt;
  servidor: { id: string; nombre: string; entityId: string };
  caso: { id: string; titulo: string } | null;
  /** null = evaluación inválida (sin propuesta). */
  evaluacion: AiEvaluation | null;
  banderasSistema: s.AttemptSystemFlag[];
}

export interface NewUser {
  entityId: string;
  email: string;
  nombre: string;
  rol: Role;
  canal: Channel;
  mentorId: string | null;
}

export function createRepos(db: Db) {
  const one = <T>(rows: T[]): T | null => rows[0] ?? null;

  return {
    ...createActivityRepos(db),
    db,
    transaction: <T>(fn: (tx: Executor) => Promise<T>) => db.transaction((tx) => fn(tx)),
    // Reportes «me pasó esto» (repos-reportes.ts).
    ...createReportRepos(db),
    ...createProgramaRepos(db),
    // Agenda de las 3 sesiones (agenda.ts).
    ...createAgendaRepos(db),

    // ---------- entidades y personas ----------
    async getEntity(id: string): Promise<Entity | null> {
      const r = one(await db.select().from(s.entities).where(eq(s.entities.id, id)));
      return r && toEntity(r);
    },

    async findUserByEmail(email: string): Promise<(User & { ultimoIngresoEn: Date | null }) | null> {
      const r = one(await db.select().from(s.users).where(eq(s.users.email, email.trim().toLowerCase())));
      return r && { ...toUser(r), ultimoIngresoEn: r.ultimoIngresoEn };
    },

    async getUser(id: string): Promise<User | null> {
      const r = one(await db.select().from(s.users).where(eq(s.users.id, id)));
      return r && toUser(r);
    },

    async createUser(u: NewUser): Promise<User> {
      const [r] = await db
        .insert(s.users)
        .values({ ...u, email: u.email.trim().toLowerCase() })
        .returning();
      return toUser(r!);
    },

    /** Marca el ingreso; devuelve true si era el primero. */
    async markLogin(userId: string, now: Date): Promise<boolean> {
      const first = await db
        .update(s.users)
        .set({ ultimoIngresoEn: now })
        .where(and(eq(s.users.id, userId), isNull(s.users.ultimoIngresoEn)))
        .returning({ id: s.users.id });
      if (first.length > 0) return true;
      await db.update(s.users).set({ ultimoIngresoEn: now }).where(eq(s.users.id, userId));
      return false;
    },

    async listUsers(entityId: string, filter: { rol?: Role | undefined; q?: string | undefined } = {}) {
      const conds = [eq(s.users.entityId, entityId)];
      if (filter.rol) conds.push(eq(s.users.rol, filter.rol));
      if (filter.q) {
        const like = `%${filter.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
        conds.push(or(ilike(s.users.nombre, like), ilike(s.users.email, like))!);
      }
      const rows = await db.select().from(s.users).where(and(...conds)).orderBy(asc(s.users.nombre));
      return rows.map((r) => ({ ...toUser(r), ultimoIngresoEn: r.ultimoIngresoEn, invitadoEn: r.invitadoEn }));
    },

    /** Datos de acceso de una persona (no salen por la API tal cual). */
    async userAccess(id: string) {
      const r = one(
        await db
          .select({ ultimoIngresoEn: s.users.ultimoIngresoEn, invitadoEn: s.users.invitadoEn, datosAutorizadosEn: s.users.datosAutorizadosEn })
          .from(s.users)
          .where(eq(s.users.id, id)),
      );
      return r;
    },

    async activateUser(id: string, data: { nombre: string; canal: Channel; now: Date }): Promise<User | null> {
      const r = one(
        await db
          .update(s.users)
          .set({ nombre: data.nombre, canal: data.canal, datosAutorizadosEn: data.now })
          .where(eq(s.users.id, id))
          .returning(),
      );
      return r && toUser(r);
    },

    async markInvited(id: string, now: Date) {
      await db.update(s.users).set({ invitadoEn: now }).where(eq(s.users.id, id));
    },

    // ---------- códigos de acceso ----------
    async createLoginCode(userId: string, codigoHash: string, venceEn: Date, creadoEn: Date = new Date()) {
      const [r] = await db.insert(s.loginCodes).values({ userId, codigoHash, venceEn, creadoEn }).returning();
      return r!;
    },

    /** El código vigente es siempre el último emitido. */
    async latestLoginCode(userId: string) {
      return one(
        await db
          .select()
          .from(s.loginCodes)
          .where(eq(s.loginCodes.userId, userId))
          .orderBy(desc(s.loginCodes.creadoEn))
          .limit(1),
      );
    },

    async registerFailedCode(id: string): Promise<number> {
      const [r] = await db
        .update(s.loginCodes)
        .set({ intentos: sql`${s.loginCodes.intentos} + 1` })
        .where(eq(s.loginCodes.id, id))
        .returning({ intentos: s.loginCodes.intentos });
      return r?.intentos ?? 0;
    },

    /** Consumo atómico: solo una petición puede usar el código. */
    async consumeLoginCode(id: string, now: Date): Promise<boolean> {
      const r = await db
        .update(s.loginCodes)
        .set({ usadoEn: now })
        .where(and(eq(s.loginCodes.id, id), isNull(s.loginCodes.usadoEn)))
        .returning({ id: s.loginCodes.id });
      return r.length === 1;
    },

    // ---------- rutas y contenido ----------
    async activeEnrollment(userId: string) {
      const r = one(
        await db
          .select()
          .from(s.enrollments)
          .innerJoin(s.routes, eq(s.routes.id, s.enrollments.routeId))
          .where(and(eq(s.enrollments.userId, userId), eq(s.enrollments.estado, 'activa')))
          .orderBy(asc(s.enrollments.creadoEn))
          .limit(1),
      );
      if (!r) return null;
      return {
        enrollment: {
          userId: r.enrollments.userId,
          routeId: r.enrollments.routeId,
          unidadesSaltadas: r.enrollments.unidadesSaltadas,
          estado: r.enrollments.estado,
        },
        route: toRoute(r.routes),
      };
    },

    async createEnrollment(userId: string, routeId: string) {
      await db.insert(s.enrollments).values({ userId, routeId }).onConflictDoNothing();
    },

    async defaultRouteForEntity(entityId: string, canal: Channel): Promise<Route | null> {
      const rows = await db.select().from(s.routes).where(eq(s.routes.entityId, entityId));
      const r = rows.find((x) => x.canal === canal) ?? rows[0];
      return r ? toRoute(r) : null;
    },

    async getRoute(id: string): Promise<Route | null> {
      const r = one(await db.select().from(s.routes).where(eq(s.routes.id, id)));
      return r && toRoute(r);
    },

    async listRoutes(entityId: string): Promise<Route[]> {
      return (await db.select().from(s.routes).where(eq(s.routes.entityId, entityId)).orderBy(asc(s.routes.nombre))).map(toRoute);
    },

    /** Filas `route_units` de la ruta, en orden. */
    async routeUnits(routeId: string): Promise<RouteUnit[]> {
      const rows = await db.select().from(s.routeUnits).where(eq(s.routeUnits.routeId, routeId)).orderBy(asc(s.routeUnits.orden));
      return rows.map((r) => ({ routeId: r.routeId, unitId: r.unitId, orden: r.orden, obligatoria: r.obligatoria }));
    },

    /**
     * Diseño de la ruta (D14): datos de la ruta y orden/obligatoria de sus unidades (el mismo
     * conjunto; la API valida antes). No toca certificados ni intentos.
     */
    async updateRoute(
      ex: Executor,
      id: string,
      patch: Partial<Pick<Route, 'nombre' | 'canal' | 'diagnosticoActivo' | 'umbral'>>,
      unidades?: readonly { unitId: string; orden: number; obligatoria: boolean }[],
    ) {
      if (Object.keys(patch).length) await ex.update(s.routes).set(patch).where(eq(s.routes.id, id));
      for (const u of unidades ?? []) {
        await ex
          .update(s.routeUnits)
          .set({ orden: u.orden, obligatoria: u.obligatoria })
          .where(and(eq(s.routeUnits.routeId, id), eq(s.routeUnits.unitId, u.unitId)));
      }
    },

    /** Unidades de la ruta en orden, con sus lecciones y casos. */
    async routeContent(routeId: string) {
      const ru = await db
        .select()
        .from(s.routeUnits)
        .innerJoin(s.units, eq(s.units.id, s.routeUnits.unitId))
        .where(eq(s.routeUnits.routeId, routeId))
        .orderBy(asc(s.routeUnits.orden));
      const unitIds = ru.map((r) => r.units.id);
      const ls = unitIds.length
        ? await db.select().from(s.lessons).where(inArray(s.lessons.unitId, unitIds)).orderBy(asc(s.lessons.orden))
        : [];
      // Solo casos aprobados por una persona: un borrador nunca aparece en la práctica.
      const cs = unitIds.length
        ? await db.select().from(s.cases).where(and(inArray(s.cases.unitId, unitIds), eq(s.cases.estado, 'aprobado')))
        : [];
      return ru.map((r) => ({
        unidad: toUnit(r.units),
        orden: r.route_units.orden,
        obligatoria: r.route_units.obligatoria,
        lecciones: ls.filter((l) => l.unitId === r.units.id).map(toLesson),
        casos: cs.filter((c) => c.unitId === r.units.id).map(toCase),
      }));
    },

    async getCase(id: string): Promise<Case | null> {
      const r = one(await db.select().from(s.cases).where(eq(s.cases.id, id)));
      return r && toCase(r);
    },

    /** Catálogo de unidades (no son de una entidad), en su orden. */
    async listUnits(): Promise<Unit[]> {
      return (await db.select().from(s.units).orderBy(asc(s.units.orden), asc(s.units.titulo))).map(toUnit);
    },

    async unitExists(id: string): Promise<boolean> {
      return (await db.select({ id: s.units.id }).from(s.units).where(eq(s.units.id, id))).length === 1;
    },

    // ---------- casos propuestos desde fichas SUIT ----------
    async createDraftCase(c: Case & { borrador: Record<string, unknown>; creadoPor: string }) {
      const [r] = await db.insert(s.cases).values({ ...c, estado: 'borrador' }).returning();
      return r!;
    },

    async getCaseRow(id: string) {
      return one(await db.select().from(s.cases).where(eq(s.cases.id, id)));
    },

    /** Aprueba solo si sigue en borrador; null si ya estaba aprobado. */
    async approveCase(id: string, borrador: Record<string, unknown>, aprobadoPor: string, aprobadoEn: Date) {
      return one(
        await db
          .update(s.cases)
          .set({ estado: 'aprobado', borrador, aprobadoPor, aprobadoEn })
          .where(and(eq(s.cases.id, id), eq(s.cases.estado, 'borrador')))
          .returning(),
      );
    },

    /** Casos que salieron de una ficha (con borrador), los más recientes primero. */
    async listSourcedCases(estado?: 'borrador' | 'aprobado') {
      const conds = [sql`${s.cases.borrador} is not null`];
      if (estado) conds.push(eq(s.cases.estado, estado));
      return db.select().from(s.cases).where(and(...conds)).orderBy(asc(s.cases.titulo));
    },

    // ---------- intentos ----------
    async createAttempt(a: { userId: string; caseId: string; modo: Mode; transcripcion: ChatMessage[]; creadoEn?: Date }) {
      const [r] = await db.insert(s.attempts).values(a).returning();
      return toAttempt(r!);
    },

    async getAttemptRow(id: string): Promise<AttemptRow | null> {
      return one(await db.select().from(s.attempts).where(eq(s.attempts.id, id)));
    },

    /** Agrega mensajes solo si el intento sigue en curso; devuelve el intento o null. */
    async appendMessages(id: string, mensajes: ChatMessage[]): Promise<Attempt | null> {
      const r = one(
        await db
          .update(s.attempts)
          .set({
            transcripcion: sql`${s.attempts.transcripcion} || ${JSON.stringify(mensajes)}::jsonb`,
            actualizadoEn: new Date(),
          })
          .where(and(eq(s.attempts.id, id), eq(s.attempts.estado, 'en_curso')))
          .returning(),
      );
      return r && toAttempt(r);
    },

    /** Cambio de estado con guarda optimista (`from`); null si otro proceso ya lo movió. */
    async setAttemptState(ex: Executor, id: string, from: AttemptState, to: AttemptState) {
      const r = one(
        await ex
          .update(s.attempts)
          .set({ estado: to, actualizadoEn: new Date() })
          .where(and(eq(s.attempts.id, id), eq(s.attempts.estado, from)))
          .returning(),
      );
      return r && toAttempt(r);
    },

    async addAttemptFlags(ex: Executor, id: string, flags: s.AttemptSystemFlag[]) {
      if (flags.length === 0) return;
      await ex
        .update(s.attempts)
        .set({
          banderas: sql`(select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from jsonb_array_elements(${s.attempts.banderas} || ${JSON.stringify(flags)}::jsonb) as x)`,
        })
        .where(eq(s.attempts.id, id));
    },

    async clearAttemptFlag(ex: Executor, id: string, flag: s.AttemptSystemFlag) {
      await ex
        .update(s.attempts)
        .set({ banderas: sql`${s.attempts.banderas} - ${flag}::text` })
        .where(eq(s.attempts.id, id));
    },

    async saveEvaluation(
      ex: Executor,
      e: { attemptId: string; evaluacion: AiEvaluation; modelo: string; versionRubrica: string },
    ) {
      await ex.insert(s.aiEvaluations).values({
        ...e,
        total: e.evaluacion.total,
        confianza: e.evaluacion.confianza,
        banderas: e.evaluacion.banderas,
      });
    },

    async getEvaluation(attemptId: string): Promise<StoredEvaluation | null> {
      const r = one(await db.select().from(s.aiEvaluations).where(eq(s.aiEvaluations.attemptId, attemptId)));
      return r && toStoredEvaluation(r);
    },

    async saveReview(ex: Executor, r: HumanReview) {
      await ex.insert(s.humanReviews).values({ ...r, revisadoEn: new Date(r.revisadoEn) });
    },

    async getReview(attemptId: string): Promise<HumanReview | null> {
      const r = one(await db.select().from(s.humanReviews).where(eq(s.humanReviews.attemptId, attemptId)));
      return r && toHumanReview(r);
    },

    /** Todos los intentos de prácticas de una persona, del más antiguo al más reciente. */
    async attemptSummaries(userIds: string[]): Promise<Map<string, AttemptSummary[]>> {
      const out = new Map<string, AttemptSummary[]>();
      if (userIds.length === 0) return out;
      const rows = await db
        .select()
        .from(s.attempts)
        .leftJoin(s.cases, eq(s.cases.id, s.attempts.caseId))
        .leftJoin(s.aiEvaluations, eq(s.aiEvaluations.attemptId, s.attempts.id))
        .leftJoin(s.humanReviews, eq(s.humanReviews.attemptId, s.attempts.id))
        .where(inArray(s.attempts.userId, userIds))
        .orderBy(asc(s.attempts.creadoEn));
      for (const r of rows) {
        const list = out.get(r.attempts.userId) ?? [];
        list.push({
          attempt: toAttempt(r.attempts),
          unitId: r.cases?.unitId ?? null,
          banderasSistema: r.attempts.banderas,
          evaluacion: r.ai_evaluations?.evaluacion ?? null,
          revision: r.human_reviews ? toHumanReview(r.human_reviews) : null,
        });
        out.set(r.attempts.userId, list);
      }
      return out;
    },

    /** Intentos de servidores de la entidad en los estados dados, con su propuesta (si la hay). */
    async reviewRows(entityId: string, estados: AttemptState[]): Promise<PendingReviewRow[]> {
      const rows = await db
        .select()
        .from(s.attempts)
        .innerJoin(s.users, eq(s.users.id, s.attempts.userId))
        .leftJoin(s.aiEvaluations, eq(s.aiEvaluations.attemptId, s.attempts.id))
        .leftJoin(s.cases, eq(s.cases.id, s.attempts.caseId))
        .where(and(eq(s.users.entityId, entityId), inArray(s.attempts.estado, estados)))
        .orderBy(asc(s.attempts.creadoEn));
      return rows.map((r) => ({
        attempt: toAttempt(r.attempts),
        servidor: { id: r.users.id, nombre: r.users.nombre, entityId: r.users.entityId },
        caso: r.cases ? { id: r.cases.id, titulo: r.cases.titulo } : null,
        evaluacion: r.ai_evaluations?.evaluacion ?? null,
        banderasSistema: r.attempts.banderas,
      }));
    },

    async setSkippedUnits(userId: string, routeId: string, unidadesSaltadas: string[]) {
      await db
        .update(s.enrollments)
        .set({ unidadesSaltadas })
        .where(and(eq(s.enrollments.userId, userId), eq(s.enrollments.routeId, routeId)));
    },

    async getLesson(id: string): Promise<Lesson | null> {
      const r = one(await db.select().from(s.lessons).where(eq(s.lessons.id, id)));
      return r && toLesson(r);
    },

    // ---------- avance de lecciones ----------
    async getLessonProgress(userId: string, lessonId: string) {
      return one(await db.select().from(s.lessonProgress).where(and(eq(s.lessonProgress.userId, userId), eq(s.lessonProgress.lessonId, lessonId))));
    },

    /** Guarda el avance; devuelve true si la lección quedó completada por PRIMERA vez. */
    async saveLessonProgress(
      ex: Executor,
      p: { userId: string; lessonId: string; transcripcion: ChatMessage[]; respuestas: Record<string, boolean>; completada: boolean; now: Date },
    ): Promise<boolean> {
      const prev = one(
        await ex.select().from(s.lessonProgress).where(and(eq(s.lessonProgress.userId, p.userId), eq(s.lessonProgress.lessonId, p.lessonId))),
      );
      const completadaEn = prev?.completadaEn ?? (p.completada ? p.now : null);
      await ex
        .insert(s.lessonProgress)
        .values({ userId: p.userId, lessonId: p.lessonId, transcripcion: p.transcripcion, respuestas: p.respuestas, completadaEn, actualizadoEn: p.now })
        .onConflictDoUpdate({
          target: [s.lessonProgress.userId, s.lessonProgress.lessonId],
          set: { transcripcion: p.transcripcion, respuestas: p.respuestas, completadaEn, actualizadoEn: p.now },
        });
      return !prev?.completadaEn && completadaEn !== null;
    },

    // ---------- certificados ----------
    async findCertificate(userId: string, routeId: string) {
      return one(await db.select().from(s.certificates).where(and(eq(s.certificates.userId, userId), eq(s.certificates.routeId, routeId))));
    },

    async createCertificate(
      ex: Executor,
      c: { userId: string; routeId: string; validadoPor: string; codigo: string; unidades: s.CertificateUnitRecord[]; emitidoEn: Date; venceEn?: Date },
    ) {
      const [r] = await ex.insert(s.certificates).values(c).returning();
      return r!;
    },

    /** Para la verificación pública: solo nombre, ruta y entidad. */
    async certificateByCode(codigo: string) {
      const r = one(
        await db
          .select({ c: s.certificates, nombre: s.users.nombre, ruta: s.routes.nombre, entidad: s.entities.nombre })
          .from(s.certificates)
          .innerJoin(s.users, eq(s.users.id, s.certificates.userId))
          .innerJoin(s.routes, eq(s.routes.id, s.certificates.routeId))
          .innerJoin(s.entities, eq(s.entities.id, s.routes.entityId))
          .where(eq(s.certificates.codigo, codigo)),
      );
      return r;
    },

    // ---------- diagnóstico ----------
    async createDiagnostic(d: { userId: string; routeId: string; modo: Mode; casos: string[]; transcripciones: ChatMessage[][]; creadoEn?: Date }) {
      const [r] = await db.insert(s.diagnostics).values(d).returning();
      return r!;
    },

    async getDiagnostic(id: string): Promise<DiagnosticRow | null> {
      return one(await db.select().from(s.diagnostics).where(eq(s.diagnostics.id, id)));
    },

    /** Guarda el turno solo si el diagnóstico sigue en curso. */
    async saveDiagnosticTurn(id: string, casoActual: number, transcripciones: ChatMessage[][]): Promise<DiagnosticRow | null> {
      return one(
        await db
          .update(s.diagnostics)
          .set({ casoActual, transcripciones })
          .where(and(eq(s.diagnostics.id, id), eq(s.diagnostics.estado, 'en_curso')))
          .returning(),
      );
    },

    async finishDiagnostic(
      id: string,
      f: { fortalezas: string[]; focos: string[]; sugerencia: s.StoredRouteSuggestion; terminadoEn: Date },
    ): Promise<DiagnosticRow | null> {
      return one(
        await db
          .update(s.diagnostics)
          .set({ ...f, estado: 'terminado', rutaEstado: 'pendiente' })
          .where(and(eq(s.diagnostics.id, id), eq(s.diagnostics.estado, 'en_curso')))
          .returning(),
      );
    },

    async latestFinishedDiagnostic(userId: string): Promise<DiagnosticRow | null> {
      return one(
        await db
          .select()
          .from(s.diagnostics)
          .where(and(eq(s.diagnostics.userId, userId), eq(s.diagnostics.estado, 'terminado')))
          .orderBy(desc(s.diagnostics.terminadoEn))
          .limit(1),
      );
    },

    async reviewDiagnosticRoute(id: string, estado: 'confirmada' | 'ajustada', by: string, at: Date) {
      await db.update(s.diagnostics).set({ rutaEstado: estado, rutaRevisadaPor: by, rutaRevisadaEn: at }).where(eq(s.diagnostics.id, id));
    },

    /** Diagnósticos terminados con la ruta pendiente de confirmación en la entidad (el último por persona). */
    async pendingRouteDiagnostics(entityId: string) {
      const rows = await db
        .select({ d: s.diagnostics, nombre: s.users.nombre })
        .from(s.diagnostics)
        .innerJoin(s.users, eq(s.users.id, s.diagnostics.userId))
        .where(and(eq(s.users.entityId, entityId), eq(s.diagnostics.estado, 'terminado')))
        .orderBy(desc(s.diagnostics.terminadoEn));
      const seen = new Set<string>();
      return rows
        .filter((r) => (seen.has(r.d.userId) ? false : (seen.add(r.d.userId), true)))
        .filter((r) => r.d.rutaEstado === 'pendiente');
    },

    // ---------- eventos ----------
    /** Guarda el evento (fuente de verdad) y devuelve su id y fecha para copiarlo a la analítica. */
    async addEvent(ex: Executor, userId: string, tipo: string, payload: Record<string, unknown> = {}, creadoEn?: Date) {
      const [r] = await ex
        .insert(s.events)
        .values({ userId, tipo, payload, ...(creadoEn ? { creadoEn } : {}) })
        .returning({ id: s.events.id, creadoEn: s.events.creadoEn });
      return { id: r!.id, creadoEn: iso(r!.creadoEn) };
    },

    /** Eventos con la entidad de la persona (para volver a copiar a la analítica). */
    async eventsWithEntity(filter: { tipos?: string[] } = {}) {
      const rows = await db
        .select({ e: s.events, entityId: s.users.entityId })
        .from(s.events)
        .innerJoin(s.users, eq(s.users.id, s.events.userId))
        .where(filter.tipos?.length ? inArray(s.events.tipo, filter.tipos) : undefined)
        .orderBy(asc(s.events.creadoEn));
      return rows.map((r) => ({
        id: r.e.id,
        userId: r.e.userId,
        entityId: r.entityId,
        tipo: r.e.tipo,
        payload: r.e.payload,
        creadoEn: iso(r.e.creadoEn),
      }));
    },

    async userIdsWithEvent(userIds: string[], tipo: string): Promise<Set<string>> {
      if (userIds.length === 0) return new Set();
      const rows = await db
        .selectDistinct({ userId: s.events.userId })
        .from(s.events)
        .where(and(inArray(s.events.userId, userIds), eq(s.events.tipo, tipo)));
      return new Set(rows.map((r) => r.userId));
    },

    /** Fecha del último evento de ese tipo de la persona (null si no hay). */
    async lastEventAt(userId: string, tipo: string): Promise<Date | null> {
      const r = one(
        await db
          .select({ creadoEn: s.events.creadoEn })
          .from(s.events)
          .where(and(eq(s.events.userId, userId), eq(s.events.tipo, tipo)))
          .orderBy(desc(s.events.creadoEn))
          .limit(1),
      );
      return r?.creadoEn ?? null;
    },

    async eventPayloads(userId: string, tipo: string): Promise<Record<string, unknown>[]> {
      const rows = await db
        .select({ payload: s.events.payload })
        .from(s.events)
        .where(and(eq(s.events.userId, userId), eq(s.events.tipo, tipo)));
      return rows.map((r) => r.payload);
    },
  };
}

export type Repos = ReturnType<typeof createRepos>;
