import { and, count, desc, eq, inArray, ne, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Activity, ActivityFields, ActivityState, XpMotivo } from '@servigov/contracts';
import type { Db, Executor } from './client';
import * as s from './schema';

/*
 * Actividades propias por entidad y su asistencia. Solo datos: las reglas (quién edita,
 * cuatro ojos, estados) viven en la API. La XP de «actividad asistida» se escribe directo en
 * `xp_ledger` (el índice único por persona, motivo y `refId` la hace idempotente).
 */

export interface NewActivity {
  entityId: string;
  autorId: string;
  idea: string;
  campos: ActivityFields;
  propuestaIa: boolean;
  now: Date;
}

export interface ActivityFilter {
  entityId?: string | undefined;
  estados?: readonly ActivityState[] | undefined;
  /** Excluye las de este autor (la bandeja no muestra las propias). */
  excluirAutor?: string | undefined;
}

export function createActivityRepos(db: Db) {
  const autor = alias(s.users, 'autor');
  const revisor = alias(s.users, 'revisor');

  const asistentes = async (ids: string[]): Promise<Map<string, number>> => {
    if (ids.length === 0) return new Map();
    const rows = await db
      .select({ id: s.activityAttendance.activityId, n: count() })
      .from(s.activityAttendance)
      .where(inArray(s.activityAttendance.activityId, ids))
      .groupBy(s.activityAttendance.activityId);
    return new Map(rows.map((r) => [r.id, Number(r.n)]));
  };

  const select = async (where: SQL | undefined): Promise<Activity[]> => {
    const rows = await db
      .select({ a: s.activities, autorNombre: autor.nombre, revisorNombre: revisor.nombre })
      .from(s.activities)
      .innerJoin(autor, eq(autor.id, s.activities.autorId))
      .leftJoin(revisor, eq(revisor.id, s.activities.revisadaPor))
      .where(where)
      .orderBy(desc(s.activities.creadoEn));
    const n = await asistentes(rows.map((r) => r.a.id));
    return rows.map(({ a, autorNombre, revisorNombre }) => ({
      ...a.campos,
      id: a.id,
      entityId: a.entityId,
      autor: { id: a.autorId, nombre: autorNombre },
      idea: a.idea,
      estado: a.estado,
      propuestaIa: a.propuestaIa,
      revisadaPor: a.revisadaPor && revisorNombre ? { id: a.revisadaPor, nombre: revisorNombre } : null,
      motivoRechazo: a.motivoRechazo,
      asistentes: n.get(a.id) ?? 0,
      creadoEn: a.creadoEn.toISOString(),
    }));
  };

  return {
    async createActivity(a: NewActivity): Promise<Activity> {
      const [r] = await db
        .insert(s.activities)
        .values({ entityId: a.entityId, autorId: a.autorId, idea: a.idea, campos: a.campos, propuestaIa: a.propuestaIa, estado: 'borrador', creadoEn: a.now })
        .returning({ id: s.activities.id });
      return (await select(eq(s.activities.id, r!.id)))[0]!;
    },

    async getActivity(id: string): Promise<Activity | null> {
      return (await select(eq(s.activities.id, id)))[0] ?? null;
    },

    async listActivities(f: ActivityFilter = {}): Promise<Activity[]> {
      const conds: SQL[] = [];
      if (f.entityId) conds.push(eq(s.activities.entityId, f.entityId));
      if (f.estados?.length) conds.push(inArray(s.activities.estado, [...f.estados]));
      if (f.excluirAutor) conds.push(ne(s.activities.autorId, f.excluirAutor));
      return select(conds.length ? and(...conds) : undefined);
    },

    /** Cambia los campos solo si sigue en el estado esperado. false = ya cambió (carrera). */
    async updateActivityFields(id: string, campos: ActivityFields, estado: ActivityState): Promise<boolean> {
      const r = await db
        .update(s.activities)
        .set({ campos })
        .where(and(eq(s.activities.id, id), eq(s.activities.estado, estado)))
        .returning({ id: s.activities.id });
      return r.length > 0;
    },

    /** Transición condicional `desde` → `hacia`. false si otra petición la movió antes. */
    async setActivityState(
      ex: Executor,
      id: string,
      desde: ActivityState,
      hacia: ActivityState,
      revision?: { revisadaPor: string; revisadaEn: Date; motivoRechazo: string | null },
    ): Promise<boolean> {
      const r = await ex
        .update(s.activities)
        .set({ estado: hacia, ...(revision ?? {}) })
        .where(and(eq(s.activities.id, id), eq(s.activities.estado, desde)))
        .returning({ id: s.activities.id });
      return r.length > 0;
    },

    /** Marca asistencia una vez. false = esa persona ya estaba. */
    async addAttendance(ex: Executor, activityId: string, userId: string, now: Date): Promise<boolean> {
      const r = await ex
        .insert(s.activityAttendance)
        .values({ activityId, userId, creadoEn: now })
        .onConflictDoNothing()
        .returning({ userId: s.activityAttendance.userId });
      return r.length > 0;
    },

    /** Inserta XP directo en `xp_ledger`; idempotente por (persona, motivo, refId). */
    async addXpEntry(ex: Executor, e: { userId: string; motivo: XpMotivo; xp: number; refId: string; now: Date }): Promise<boolean> {
      const r = await ex
        .insert(s.xpLedger)
        .values({ userId: e.userId, motivo: e.motivo, xp: e.xp, refId: e.refId, creadoEn: e.now })
        .onConflictDoNothing()
        .returning({ id: s.xpLedger.id });
      return r.length > 0;
    },

    async xpEntries(userId: string) {
      return db.select().from(s.xpLedger).where(eq(s.xpLedger.userId, userId));
    },
  };
}

export type ActivityRepos = ReturnType<typeof createActivityRepos>;
