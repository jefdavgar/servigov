import { and, asc, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { Device, PuntoAtencion, ReminderPrefs, SessionKind, XpMotivo } from '@servigov/contracts';
import type { Db, Executor } from './client';
import * as s from './schema';

/*
 * Repositorios del programa «Cuidadores de la Confianza»: XP, repasos, recordatorios, sesiones y
 * puntos. Sin reglas de negocio (viven en `apps/api/src/domain`).
 */

export const DEFAULT_REMINDER_PREFS: ReminderPrefs = { activo: true, hora: '07:30', canal: 'app', dias: [1, 2, 3, 4, 5, 6] };

export type RepasoRow = typeof s.repasos.$inferSelect;
export type SessionRow = typeof s.sessions.$inferSelect;

const toPrefs = (r: typeof s.reminderPrefs.$inferSelect): ReminderPrefs => ({ activo: r.activo, hora: r.hora, canal: r.canal, dias: r.dias });

export function createProgramaRepos(db: Db) {
  return {
    // ---------- XP ----------
    /** Idempotente por (persona, motivo, refId): true solo si la fila es nueva. */
    async addXp(ex: Executor, x: { userId: string; motivo: XpMotivo; xp: number; refId: string; creadoEn: Date }): Promise<boolean> {
      const r = await ex.insert(s.xpLedger).values(x).onConflictDoNothing().returning({ id: s.xpLedger.id });
      return r.length > 0;
    },

    async xpTotal(userId: string): Promise<number> {
      const [r] = await db.select({ total: sql<number>`coalesce(sum(${s.xpLedger.xp}), 0)::int` }).from(s.xpLedger).where(eq(s.xpLedger.userId, userId));
      return Number(r?.total ?? 0);
    },

    async xpRecent(userId: string, limit: number) {
      return db
        .select({ motivo: s.xpLedger.motivo, xp: s.xpLedger.xp, creadoEn: s.xpLedger.creadoEn })
        .from(s.xpLedger)
        .where(eq(s.xpLedger.userId, userId))
        .orderBy(desc(s.xpLedger.creadoEn))
        .limit(limit);
    },

    /** Fechas de las filas de XP con esos motivos (para la racha). */
    async xpDates(userId: string, motivos: readonly XpMotivo[]): Promise<Date[]> {
      const rows = await db
        .select({ creadoEn: s.xpLedger.creadoEn })
        .from(s.xpLedger)
        .where(and(eq(s.xpLedger.userId, userId), inArray(s.xpLedger.motivo, [...motivos])));
      return rows.map((r) => r.creadoEn);
    },

    // ---------- repasos ----------
    /** Crea las rondas que falten (ronda = 1, 2, 3 en el orden de `fechas`). Devuelve cuántas creó. */
    async ensureRepasos(ex: Executor, userId: string, unitId: string, fechas: readonly Date[]): Promise<number> {
      const r = await ex
        .insert(s.repasos)
        .values(fechas.map((venceEn, i) => ({ userId, unitId, ronda: i + 1, venceEn })))
        .onConflictDoNothing()
        .returning({ id: s.repasos.id });
      return r.length;
    },

    /** Repasos sin hacer que vencen antes de `hasta`, con su unidad. */
    async repasosPendientes(userId: string, hasta: Date) {
      return db
        .select({ r: s.repasos, titulo: s.units.titulo, habilidad: s.units.habilidad })
        .from(s.repasos)
        .innerJoin(s.units, eq(s.units.id, s.repasos.unitId))
        .where(and(eq(s.repasos.userId, userId), isNull(s.repasos.hechoEn), lt(s.repasos.venceEn, hasta)))
        .orderBy(asc(s.repasos.venceEn), asc(s.repasos.ronda));
    },

    async getRepaso(id: string): Promise<RepasoRow | null> {
      const [r] = await db.select().from(s.repasos).where(eq(s.repasos.id, id));
      return r ?? null;
    },

    /** Marca hecho solo la primera vez: true si esta llamada lo completó. */
    async completeRepaso(ex: Executor, id: string, r: { aciertos: number; total: number; hechoEn: Date }): Promise<boolean> {
      const rows = await ex
        .update(s.repasos)
        .set(r)
        .where(and(eq(s.repasos.id, id), isNull(s.repasos.hechoEn)))
        .returning({ id: s.repasos.id });
      return rows.length > 0;
    },

    // ---------- recordatorios ----------
    async getReminderPrefs(userId: string): Promise<ReminderPrefs> {
      const [r] = await db.select().from(s.reminderPrefs).where(eq(s.reminderPrefs.userId, userId));
      return r ? toPrefs(r) : DEFAULT_REMINDER_PREFS;
    },

    async saveReminderPrefs(userId: string, p: ReminderPrefs): Promise<ReminderPrefs> {
      const [r] = await db
        .insert(s.reminderPrefs)
        .values({ userId, ...p })
        .onConflictDoUpdate({ target: s.reminderPrefs.userId, set: p })
        .returning();
      return toPrefs(r!);
    },

    /** Personas con repasos sin hacer ni recordar que vencen antes de `hasta` (con sus preferencias). */
    async reminderCandidates(hasta: Date) {
      const rows = await db
        .select({ r: s.repasos, prefs: s.reminderPrefs, email: s.users.email, nombre: s.users.nombre })
        .from(s.repasos)
        .innerJoin(s.users, eq(s.users.id, s.repasos.userId))
        .leftJoin(s.reminderPrefs, eq(s.reminderPrefs.userId, s.repasos.userId))
        .where(and(isNull(s.repasos.hechoEn), isNull(s.repasos.recordadoEn), lt(s.repasos.venceEn, hasta)));
      const byUser = new Map<string, { userId: string; email: string; nombre: string; prefs: ReminderPrefs; repasos: RepasoRow[] }>();
      for (const row of rows) {
        const p = byUser.get(row.r.userId) ?? {
          userId: row.r.userId,
          email: row.email,
          nombre: row.nombre,
          prefs: row.prefs ? toPrefs(row.prefs) : DEFAULT_REMINDER_PREFS,
          repasos: [],
        };
        p.repasos.push(row.r);
        byUser.set(row.r.userId, p);
      }
      return [...byUser.values()];
    },

    async markReminded(ids: readonly string[], at: Date) {
      if (ids.length) await db.update(s.repasos).set({ recordadoEn: at }).where(and(inArray(s.repasos.id, [...ids]), isNull(s.repasos.recordadoEn)));
    },

    // ---------- sesiones ----------
    /** true si la sesión es nueva; false si ese id ya existía (de esta u otra persona). */
    async startSession(x: { id: string; userId: string; tipo: SessionKind; dispositivo: Device; refId: string | null; iniciadaEn: Date }): Promise<boolean> {
      const r = await db.insert(s.sessions).values(x).onConflictDoNothing().returning({ id: s.sessions.id });
      return r.length > 0;
    },

    async getSession(id: string): Promise<SessionRow | null> {
      const [r] = await db.select().from(s.sessions).where(eq(s.sessions.id, id));
      return r ?? null;
    },

    /** Califica solo la primera vez: true si esta llamada guardó el puntaje. */
    async rateSession(id: string, userId: string, puntaje: number): Promise<boolean> {
      const r = await db
        .update(s.sessions)
        .set({ puntaje })
        .where(and(eq(s.sessions.id, id), eq(s.sessions.userId, userId), isNull(s.sessions.puntaje)))
        .returning({ id: s.sessions.id });
      return r.length > 0;
    },

    // ---------- avance, certificado y puntos ----------
    async lessonProgressOf(userId: string) {
      return db
        .select({ lessonId: s.lessonProgress.lessonId, respuestas: s.lessonProgress.respuestas, completadaEn: s.lessonProgress.completadaEn })
        .from(s.lessonProgress)
        .where(eq(s.lessonProgress.userId, userId));
    },

    async latestCertificate(userId: string) {
      const [r] = await db.select().from(s.certificates).where(eq(s.certificates.userId, userId)).orderBy(desc(s.certificates.emitidoEn)).limit(1);
      return r ?? null;
    },

    async listPuntos(): Promise<PuntoAtencion[]> {
      return (await db.select().from(s.puntos).orderBy(asc(s.puntos.nombre))).map((p) => ({ id: p.id, nombre: p.nombre, tipo: p.tipo, localidad: p.localidad }));
    },
  };
}
