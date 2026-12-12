import { and, asc, eq, sql } from 'drizzle-orm';
import type { AgendaHora, SesionAgenda } from '@servigov/contracts';
import type { Db, Executor } from './client';
import * as s from './schema';

/*
 * Sesiones agendadas (3 por persona). Solo datos y atomicidad (cupo, un día, un número): las reglas
 * de horario, orden y pasado viven en `@servigov/contracts` (agenda.ts) y las aplica la API antes de llamar aquí.
 */

type Fila = typeof s.agendaSesiones.$inferSelect;

const toSesion = (r: Fila): SesionAgenda => ({
  id: r.id,
  userId: r.userId,
  entityId: r.entityId,
  numero: r.numero as SesionAgenda['numero'],
  fecha: r.fecha,
  hora: r.hora as AgendaHora,
  estado: r.estado,
  creadoEn: r.creadoEn.toISOString(),
});

export type AgendaConflicto = 'sin_cupo' | 'mismo_dia' | 'numero_ocupado' | 'no_encontrada';
export type AgendaResultado = { ok: true; sesion: SesionAgenda } | { ok: false; conflicto: AgendaConflicto };

export interface NuevaSesion {
  userId: string;
  entityId: string;
  numero: number;
  fecha: string;
  hora: string;
  capacidad: number;
  now: Date;
}

export interface ServidorAgenda {
  id: string;
  nombre: string;
  email: string;
  entityId: string;
  entidad: string;
}

export function createAgendaRepos(db: Db) {
  const activa = eq(s.agendaSesiones.estado, 'agendada');
  const lock = (ex: Executor, clave: string) => ex.execute(sql`select pg_advisory_xact_lock(hashtext(${clave}))`);
  const ocupados = async (ex: Executor, fecha: string, hora: string): Promise<number> => {
    const [r] = await ex
      .select({ n: sql<number>`count(*)::int` })
      .from(s.agendaSesiones)
      .where(and(activa, eq(s.agendaSesiones.fecha, fecha), eq(s.agendaSesiones.hora, hora)));
    return r?.n ?? 0;
  };

  return {
    /** Personas agendadas por franja entre dos fechas (inclusive). */
    async agendaOcupacion(desde: string, hasta: string): Promise<{ fecha: string; hora: string; n: number }[]> {
      return db
        .select({ fecha: s.agendaSesiones.fecha, hora: s.agendaSesiones.hora, n: sql<number>`count(*)::int` })
        .from(s.agendaSesiones)
        .where(and(activa, sql`${s.agendaSesiones.fecha} >= ${desde}`, sql`${s.agendaSesiones.fecha} <= ${hasta}`))
        .groupBy(s.agendaSesiones.fecha, s.agendaSesiones.hora);
    },

    async agendaGet(id: string): Promise<SesionAgenda | null> {
      const [r] = await db.select().from(s.agendaSesiones).where(eq(s.agendaSesiones.id, id));
      return r ? toSesion(r) : null;
    },

    /** Agendadas de una persona, de la primera a la última. */
    async agendaDeServidor(userId: string): Promise<SesionAgenda[]> {
      const rows = await db.select().from(s.agendaSesiones).where(and(activa, eq(s.agendaSesiones.userId, userId))).orderBy(asc(s.agendaSesiones.numero));
      return rows.map(toSesion);
    },

    /** Agendadas de una entidad (`null` = todas), por fecha. */
    async agendaDeEntidad(entityId: string | null): Promise<SesionAgenda[]> {
      const rows = await db
        .select()
        .from(s.agendaSesiones)
        .where(entityId ? and(activa, eq(s.agendaSesiones.entityId, entityId)) : activa)
        .orderBy(asc(s.agendaSesiones.fecha), asc(s.agendaSesiones.hora));
      return rows.map(toSesion);
    },

    /** Personas con rol servidor de una entidad (`null` = todas), con el nombre de su entidad. */
    async agendaServidores(entityId: string | null): Promise<ServidorAgenda[]> {
      const rows = await db
        .select({ id: s.users.id, nombre: s.users.nombre, email: s.users.email, entityId: s.users.entityId, entidad: s.entities.nombre })
        .from(s.users)
        .innerJoin(s.entities, eq(s.entities.id, s.users.entityId))
        .where(entityId ? and(eq(s.users.rol, 'servidor'), eq(s.users.entityId, entityId)) : eq(s.users.rol, 'servidor'))
        .orderBy(asc(s.entities.nombre), asc(s.users.nombre));
      return rows;
    },

    /** Agenda con cupo, un día y un número verificados dentro de la transacción. */
    async agendaReservar(n: NuevaSesion): Promise<AgendaResultado> {
      return db.transaction(async (tx) => {
        await lock(tx, `agenda:slot:${n.fecha}:${n.hora}`);
        await lock(tx, `agenda:user:${n.userId}`);
        if ((await ocupados(tx, n.fecha, n.hora)) >= n.capacidad) return { ok: false, conflicto: 'sin_cupo' } as const;
        const propias = await tx.select().from(s.agendaSesiones).where(and(activa, eq(s.agendaSesiones.userId, n.userId)));
        if (propias.some((p) => p.fecha === n.fecha)) return { ok: false, conflicto: 'mismo_dia' } as const;
        if (propias.some((p) => p.numero === n.numero)) return { ok: false, conflicto: 'numero_ocupado' } as const;
        const [r] = await tx.insert(s.agendaSesiones).values({ userId: n.userId, entityId: n.entityId, numero: n.numero, fecha: n.fecha, hora: n.hora, estado: 'agendada', creadoEn: n.now }).returning();
        return { ok: true, sesion: toSesion(r!) } as const;
      });
    },

    /** Mueve una sesión agendada a otra franja (misma verificación atómica). */
    async agendaMover(id: string, fecha: string, hora: string, capacidad: number): Promise<AgendaResultado> {
      return db.transaction(async (tx) => {
        const [actual] = await tx.select().from(s.agendaSesiones).where(and(activa, eq(s.agendaSesiones.id, id)));
        if (!actual) return { ok: false, conflicto: 'no_encontrada' } as const;
        await lock(tx, `agenda:slot:${fecha}:${hora}`);
        await lock(tx, `agenda:user:${actual.userId}`);
        const mismaFranja = actual.fecha === fecha && actual.hora === hora;
        if (!mismaFranja && (await ocupados(tx, fecha, hora)) >= capacidad) return { ok: false, conflicto: 'sin_cupo' } as const;
        const propias = await tx.select().from(s.agendaSesiones).where(and(activa, eq(s.agendaSesiones.userId, actual.userId)));
        if (propias.some((p) => p.id !== id && p.fecha === fecha)) return { ok: false, conflicto: 'mismo_dia' } as const;
        const [r] = await tx.update(s.agendaSesiones).set({ fecha, hora, externoId: null }).where(eq(s.agendaSesiones.id, id)).returning();
        return { ok: true, sesion: toSesion(r!) } as const;
      });
    },

    /** Cancela (queda de historial y libera cupo, día y número). null = no estaba agendada. */
    async agendaCancelar(id: string): Promise<SesionAgenda | null> {
      const [r] = await db.update(s.agendaSesiones).set({ estado: 'cancelada' }).where(and(activa, eq(s.agendaSesiones.id, id))).returning();
      return r ? toSesion(r) : null;
    },

    async agendaExterno(id: string): Promise<string | null> {
      const [r] = await db.select({ e: s.agendaSesiones.externoId }).from(s.agendaSesiones).where(eq(s.agendaSesiones.id, id));
      return r?.e ?? null;
    },

    async agendaGuardarExterno(id: string, externoId: string | null): Promise<void> {
      await db.update(s.agendaSesiones).set({ externoId }).where(eq(s.agendaSesiones.id, id));
    },

    /** Siembra de demostración. */
    async agendaInsertar(filas: { userId: string; entityId: string; numero: number; fecha: string; hora: string; now: Date }[]): Promise<void> {
      if (filas.length) await db.insert(s.agendaSesiones).values(filas.map((f) => ({ ...f, estado: 'agendada' as const, creadoEn: f.now })));
    },
  };
}

export type AgendaRepos = ReturnType<typeof createAgendaRepos>;
