import { FRANJAS_HORA, esDiaDeSesion, fechaDeBogota, sumarDiasFecha, type AgendaHora } from '@servigov/contracts';
import type { Db } from './client';
import * as s from './schema';

/*
 * Sesiones de ejemplo para que la vista del enlace no salga vacía. Todo cae en días de sesión
 * futuros (lunes a viernes) contados desde la fecha de la siembra: correr `db:seed` el día de la demo.
 */

/** Festivos fijos (mes-día): la siembra no cae en ellos. Los que se trasladan los valida la API al reservar. */
const FIJOS = new Set(['01-01', '05-01', '07-20', '08-07', '12-08', '12-25']);
const sinFestivos: ReadonlySet<string> = { has: (f: string) => FIJOS.has(f.slice(5)) } as ReadonlySet<string>;

/** El día de sesión que está `n` días de sesión después de `desde` (n ≥ 1). */
export function diaDeSesionDespues(desde: string, n: number): string {
  let f = desde;
  for (let i = 0; i < n; ) {
    f = sumarDiasFecha(f, 1);
    if (esDiaDeSesion(f, sinFestivos)) i++;
  }
  return f;
}

export interface SembrarAgenda {
  entityId: string;
  ahora: Date;
  /** Cuántas sesiones agendar a cada persona (1 a 3), con la primera franja de partida. */
  personas: { userId: string; sesiones: number; franja: number }[];
}

export async function sembrarAgenda(db: Db, o: SembrarAgenda): Promise<void> {
  const hoy = fechaDeBogota(o.ahora);
  const filas: (typeof s.agendaSesiones.$inferInsert)[] = [];
  for (const p of o.personas) {
    for (let k = 0; k < p.sesiones; k++) {
      filas.push({
        userId: p.userId,
        entityId: o.entityId,
        numero: k + 1,
        // Cada sesión, 3 días de sesión después de la anterior; la primera, a partir de mañana.
        fecha: diaDeSesionDespues(hoy, 1 + k * 3 + (p.franja % 2)),
        hora: FRANJAS_HORA[(p.franja + k * 2) % FRANJAS_HORA.length] as AgendaHora,
        estado: 'agendada',
        creadoEn: o.ahora,
      });
    }
  }
  if (filas.length) await db.insert(s.agendaSesiones).values(filas);
}
