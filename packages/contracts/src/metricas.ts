import { z } from 'zod';
import { Id, IsoDateTime } from './common';
import { ProgramDashboardQuery } from './programa';

/*
 * Métricas del reto (acceso, uso, recurrencia, satisfacción y recertificación) por entidad.
 * Complementan el tablero del programa (`/api/programa/tablero`), que ya trae acceso, uso,
 * recurrencia, satisfacción promedio y la meta del 10 %. Definiciones en `docs/metricas-reto.md`.
 * Solo conteos y porcentajes: ningún dato de personas.
 */

/** Días de aviso antes de que venza un certificado (vigencia anual). */
export const RECERT_AVISO_DIAS = 60;
/** Una calificación 1-5 cuenta como «satisfecho» desde este puntaje. */
export const SATISFECHO_DESDE = 4;
/** Semanas seguidas con actividad para contar la racha del programa. */
export const RACHA_SEMANAS = 3;

export const MetricasQuery = ProgramDashboardQuery;
export type MetricasQuery = z.input<typeof MetricasQuery>;

const pct = z.number().min(0).max(100).nullable();
const n0 = z.number().int().min(0);

export const MetricasBloque = z.object({
  servidores: n0,
  acceso: z.object({
    /** Servidores con la cuenta activada. */
    conAcceso: n0,
    /** Activaron su cuenta / registrados (invitados). */
    activaronPct: pct,
    /** Promedio de horas entre activar la cuenta y la primera lección o clase; null si nadie empezó. */
    primeraLeccionHoras: z.number().min(0).nullable(),
    /** Con acceso que empezaron una lección dentro de los 7 días siguientes / con acceso. */
    empezaron7dPct: pct,
  }),
  uso: z.object({
    activos7d: n0,
    activos30d: n0,
    /** Activos 7 días / con acceso (semanales). */
    activos7dPct: pct,
    /** Activos 30 días / con acceso (mensuales). */
    activos30dPct: pct,
    /** Sesiones de lección o clase por semana (promedio de los últimos 30 días). */
    leccionesPorSemana: z.number().min(0).nullable(),
    /** Sesiones de práctica por semana (promedio de los últimos 30 días). */
    practicasPorSemana: z.number().min(0).nullable(),
  }),
  recurrencia: z.object({
    /** Activos la semana pasada que también lo fueron esta semana / activos la semana pasada. */
    volvioPct: pct,
    /** Con actividad en cada una de las últimas 3 semanas / con acceso. */
    rachaPct: pct,
  }),
  satisfaccion: z.object({
    promedio: z.number().min(1).max(5).nullable(),
    /** Calificaciones de 4 o 5 / calificaciones. */
    satisfechosPct: pct,
    calificaciones: n0,
  }),
  recertificacion: z.object({
    /** Certificado emitido (y validado por una persona) en los últimos 12 meses. */
    vigentes: n0,
    /** De los vigentes, los que vencen en los próximos 60 días. */
    porVencer: n0,
    /** Último certificado de hace más de 12 meses. */
    vencidos: n0,
  }),
});
export type MetricasBloque = z.infer<typeof MetricasBloque>;

export const MetricasEntidad = MetricasBloque.extend({ entityId: Id, nombre: z.string() });
export type MetricasEntidad = z.infer<typeof MetricasEntidad>;

export const MetricasRetoResponse = z.object({
  fuente: z.enum(['memoria', 'clickhouse']),
  anio: z.number().int(),
  corte: IsoDateTime,
  totales: MetricasBloque.extend({ entidades: n0 }),
  entidades: z.array(MetricasEntidad),
  /** Los datos son de ejemplo (demo) y no de personas reales. */
  datosDeEjemplo: z.boolean(),
});
export type MetricasRetoResponse = z.infer<typeof MetricasRetoResponse>;
