import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { Channel, Mode, ReportState, ReportTriage, Skill } from '@servigov/contracts';
import type { Db } from './client';
import * as s from './schema';

/*
 * Reportes «me pasó esto». Solo se guarda el texto ya redactado (lo garantiza la API).
 * Sin reglas de negocio: orden de la bandeja, permisos y vista del autor viven en la API.
 */

export type ReportRow = typeof s.reports.$inferSelect;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createReportRepos(db: Db) {
  const one = <T>(rows: T[]): T | null => rows[0] ?? null;

  return {
    async createReport(r: {
      entityId: string;
      userId: string;
      mostrarNombre: boolean;
      textoRedactado: string;
      modo: Mode;
      canal: Channel | null;
      puntoId: string | null;
      triage: ReportTriage | null;
      creadoEn: Date;
    }): Promise<ReportRow> {
      const [row] = await db.insert(s.reports).values(r).returning();
      return row!;
    },

    /** null también si el id no es un uuid (así la API responde 404 y no un error de la base). */
    async getReportRow(id: string): Promise<ReportRow | null> {
      if (!UUID.test(id)) return null;
      return one(await db.select().from(s.reports).where(eq(s.reports.id, id)));
    },

    async listReportsByUser(userId: string): Promise<ReportRow[]> {
      return db.select().from(s.reports).where(eq(s.reports.userId, userId)).orderBy(desc(s.reports.creadoEn));
    },

    /** Todas las entidades (la bandeja de contenido es del programa). */
    async listReports(estado?: ReportState): Promise<ReportRow[]> {
      return db
        .select()
        .from(s.reports)
        .where(estado ? eq(s.reports.estado, estado) : undefined)
        .orderBy(desc(s.reports.creadoEn));
    },

    /** Cambia estado y respuesta solo si el reporte no se convirtió en caso; null si no aplica. */
    async updateReportState(id: string, set: { estado: ReportState; respuesta: string | null; atendidoPor: string }): Promise<ReportRow | null> {
      if (!UUID.test(id)) return null;
      return one(await db.update(s.reports).set(set).where(and(eq(s.reports.id, id), isNull(s.reports.caseId))).returning());
    },

    /**
     * Crea el caso en borrador y lo enlaza al reporte en una transacción. null (y nada se
     * guarda) si el reporte ya tenía caso.
     */
    async convertReportToCase(input: {
      reportId: string;
      atendidoPor: string;
      caso: {
        id: string;
        unitId: string;
        titulo: string;
        personaSimulada: string;
        situacion: string;
        objetivo: string;
        vozId: string | null;
        borrador: Record<string, unknown>;
        creadoPor: string;
      };
    }) {
      class YaConvertido extends Error {}
      try {
        return await db.transaction(async (tx) => {
          const [caso] = await tx.insert(s.cases).values({ ...input.caso, estado: 'borrador' }).returning();
          const [reporte] = await tx
            .update(s.reports)
            .set({ caseId: input.caso.id, estado: 'convertido_en_caso', atendidoPor: input.atendidoPor })
            .where(and(eq(s.reports.id, input.reportId), isNull(s.reports.caseId)))
            .returning();
          if (!reporte) throw new YaConvertido();
          return { caso: caso!, reporte };
        });
      } catch (e) {
        if (e instanceof YaConvertido) return null;
        throw e;
      }
    },

    async puntoExists(id: string): Promise<boolean> {
      if (!UUID.test(id)) return false;
      return (await db.select({ id: s.puntos.id }).from(s.puntos).where(eq(s.puntos.id, id))).length === 1;
    },

    /** Primera unidad de la habilidad (por orden); si no hay, la primera del catálogo. */
    async unitIdForSkill(habilidad: Skill): Promise<string | null> {
      const r = one(
        await db
          .select({ id: s.units.id })
          .from(s.units)
          .orderBy(sql`case when ${s.units.habilidad} = ${habilidad} then 0 else 1 end`, asc(s.units.nivel), asc(s.units.orden))
          .limit(1),
      );
      return r?.id ?? null;
    },

    /**
     * XP de `reporte_enviado` una vez por persona y día: `refId` = fecha de Bogotá y el índice
     * único (user, motivo, ref) descarta el repetido. true si se sumó.
     */
    async reportXpOnce(userId: string, xp: number, refId: string): Promise<boolean> {
      const rows = await db
        .insert(s.xpLedger)
        .values({ userId, motivo: 'reporte_enviado', xp, refId })
        .onConflictDoNothing()
        .returning({ id: s.xpLedger.id });
      return rows.length === 1;
    },
  };
}
