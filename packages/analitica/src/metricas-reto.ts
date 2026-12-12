import { MetricasRetoResponse, RECERT_AVISO_DIAS, type MetricasBloque, type MetricasEntidad } from '@servigov/contracts';
import { SEMANAS_EN_30_DIAS, parametrosPrograma, type OpcionesTableroPrograma, type VentanasPrograma } from './programa';
import type { FilaEvento } from './tipos';

/*
 * Métricas del reto: acceso, uso, recurrencia, satisfacción y recertificación (docs/metricas-reto.md).
 * Igual que el tablero del programa: memoria y ClickHouse producen los mismos agregados crudos por
 * entidad (`AgregadoMetricas`, una fila por persona primero) y los cocientes se terminan aquí.
 */

const DIA = 24 * 60 * 60 * 1000;
const HORA = 60 * 60 * 1000;
/** «Empezó pronto»: primera lección dentro de los 7 días siguientes a activar la cuenta. */
export const INICIO_RAPIDO_MS = 7 * DIA;

/** Lo que necesita la consulta (memoria y ClickHouse): entidades y límites en ms. */
export interface ParametrosMetricas {
  entidades: readonly string[];
  corte: number;
  /** Límites INFERIORES EXCLUSIVOS de las 3 últimas semanas móviles: (desde7, corte], (desde14, desde7], (desde21, desde14]. */
  desde7: number;
  desde14: number;
  desde21: number;
  desde30: number;
  /** Certificado vigente = último certificado en (desde12m, corte]. */
  desde12m: number;
  /** Vigente que vence en 60 días = último certificado en (desde12m, venceHasta]. */
  venceHasta: number;
  inicio: number;
}

/** 12 meses antes de `ms` (misma regla que `desde12m` del tablero del programa). */
const hace12Meses = (ms: number): number => {
  const d = new Date(ms);
  d.setUTCMonth(d.getUTCMonth() - 12);
  return d.getTime();
};

export const parametrosMetricas = (o: OpcionesTableroPrograma): { ventanas: VentanasPrograma; parametros: ParametrosMetricas } => {
  const { ventanas, parametros: p } = parametrosPrograma(o);
  return {
    ventanas,
    parametros: {
      entidades: p.entidades,
      corte: p.corte,
      desde7: p.corte - 7 * DIA,
      desde14: p.corte - 14 * DIA,
      desde21: p.corte - 21 * DIA,
      desde30: p.desde30,
      desde12m: p.desde12m,
      venceHasta: hace12Meses(p.corte + RECERT_AVISO_DIAS * DIA),
      inicio: p.inicio,
    },
  };
};

/** Agregados crudos por entidad (lo que devuelve `sql/consultas/metricas_reto.sql`). */
export interface AgregadoMetricas {
  entity_id: string;
  con_acceso: number;
  activos_7d: number;
  activos_30d: number;
  /** Activos en la semana anterior a la actual. */
  previos_7d: number;
  /** De esos, los que también están activos esta semana. */
  volvieron_7d: number;
  /** Con actividad en las 3 últimas semanas seguidas. */
  racha_3s: number;
  lecciones_30d: number;
  practicas_30d: number;
  /** Con acceso y una primera lección o clase posterior a activar la cuenta. */
  pl_n: number;
  /** Suma de los milisegundos entre activar y la primera lección. */
  pl_suma_ms: number;
  /** De ellos, los que empezaron dentro de 7 días. */
  pl_7d: number;
  n_cal: number;
  suma_cal: number;
  cal_4: number;
  cert_vigentes: number;
  cert_por_vencer: number;
  cert_vencidos: number;
}

export const CAMPOS_AGREGADO_METRICAS = [
  'con_acceso', 'activos_7d', 'activos_30d', 'previos_7d', 'volvieron_7d', 'racha_3s', 'lecciones_30d', 'practicas_30d',
  'pl_n', 'pl_suma_ms', 'pl_7d', 'n_cal', 'suma_cal', 'cal_4', 'cert_vigentes', 'cert_por_vencer', 'cert_vencidos',
] as const satisfies readonly Exclude<keyof AgregadoMetricas, 'entity_id'>[];

export const agregadoMetricasVacio = (entity_id: string): AgregadoMetricas =>
  ({ entity_id, ...Object.fromEntries(CAMPOS_AGREGADO_METRICAS.map((c) => [c, 0])) }) as AgregadoMetricas;

/** Solo hay un conjunto de sesiones distintas por persona (varias filas con el mismo `sesion_id` cuentan una vez). */
const distintos = (xs: readonly string[]) => new Set(xs).size;

/**
 * Misma cuenta que `sql/consultas/metricas_reto.sql`: primero por persona, luego por entidad.
 * `filas` ya viene filtrado por entidad y por `creado_en <= corte`.
 */
export const agregarMetricas = (filas: Iterable<FilaEvento>, p: ParametrosMetricas): AgregadoMetricas[] => {
  const entidades = new Set(p.entidades);
  const personas = new Map<string, FilaEvento[]>();
  for (const x of filas) {
    if (!entidades.has(x.entity_id) || Date.parse(x.creado_en) > p.corte) continue;
    const k = `${x.entity_id}\u0000${x.user_id}`;
    const lista = personas.get(k);
    if (lista) lista.push(x);
    else personas.set(k, [x]);
  }
  const porEntidad = new Map<string, AgregadoMetricas>();
  const t = (x: FilaEvento) => Date.parse(x.creado_en);
  for (const evs of personas.values()) {
    const entity = evs[0]!.entity_id;
    const a = porEntidad.get(entity) ?? agregadoMetricasVacio(entity);
    porEntidad.set(entity, a);
    const de = (tipo: FilaEvento['tipo']) => evs.filter((x) => x.tipo === tipo);

    const accesos = de('acceso_activado');
    const sesiones = de('sesion_iniciada');
    const enVentana = (desde: number, hasta = Infinity) => sesiones.filter((x) => t(x) > desde && t(x) <= hasta);
    const a0 = enVentana(p.desde7).length > 0;
    const a1 = enVentana(p.desde14, p.desde7).length > 0;
    const a2 = enVentana(p.desde21, p.desde14).length > 0;
    const s30 = enVentana(p.desde30);
    if (accesos.length > 0) {
      a.con_acceso += 1;
      if (a0) a.activos_7d += 1;
      if (s30.length > 0) a.activos_30d += 1;
      if (a1) {
        a.previos_7d += 1;
        if (a0) a.volvieron_7d += 1;
      }
      if (a0 && a1 && a2) a.racha_3s += 1;
      a.lecciones_30d += distintos(s30.filter((x) => x.sesion_tipo === 'leccion' || x.sesion_tipo === 'clase').map((x) => x.sesion_id));
      a.practicas_30d += distintos(s30.filter((x) => x.sesion_tipo === 'practica').map((x) => x.sesion_id));
      const lecciones = sesiones.filter((x) => x.sesion_tipo === 'leccion' || x.sesion_tipo === 'clase');
      if (lecciones.length > 0) {
        const dif = Math.min(...lecciones.map(t)) - Math.min(...accesos.map(t));
        if (dif >= 0) {
          a.pl_n += 1;
          a.pl_suma_ms += dif;
          if (dif <= INICIO_RAPIDO_MS) a.pl_7d += 1;
        }
      }
    }
    const calificadas = de('sesion_calificada').filter((x) => t(x) >= p.inicio);
    a.n_cal += calificadas.length;
    a.suma_cal += calificadas.reduce((s, x) => s + (x.puntaje ?? 0), 0);
    a.cal_4 += calificadas.filter((x) => (x.puntaje ?? 0) >= 4).length;
    const certs = de('certificado_emitido');
    if (certs.length > 0) {
      const ultimo = Math.max(...certs.map(t));
      if (ultimo > p.desde12m) {
        a.cert_vigentes += 1;
        if (ultimo <= p.venceHasta) a.cert_por_vencer += 1;
      } else a.cert_vencidos += 1;
    }
  }
  return [...porEntidad.values()].sort((x, y) => x.entity_id.localeCompare(y.entity_id));
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (n: number, d: number): number | null => (d > 0 ? r1(Math.min(100, (n / d) * 100)) : null);

export const bloqueDe = (a: AgregadoMetricas, servidores: number): MetricasBloque => ({
  servidores,
  acceso: {
    conAcceso: a.con_acceso,
    activaronPct: pct(a.con_acceso, servidores),
    primeraLeccionHoras: a.pl_n > 0 ? r1(a.pl_suma_ms / a.pl_n / HORA) : null,
    empezaron7dPct: pct(a.pl_7d, a.con_acceso),
  },
  uso: {
    activos7d: a.activos_7d,
    activos30d: a.activos_30d,
    activos7dPct: pct(a.activos_7d, a.con_acceso),
    activos30dPct: pct(a.activos_30d, a.con_acceso),
    leccionesPorSemana: a.con_acceso > 0 ? r1(a.lecciones_30d / SEMANAS_EN_30_DIAS) : null,
    practicasPorSemana: a.con_acceso > 0 ? r1(a.practicas_30d / SEMANAS_EN_30_DIAS) : null,
  },
  recurrencia: { volvioPct: pct(a.volvieron_7d, a.previos_7d), rachaPct: pct(a.racha_3s, a.con_acceso) },
  satisfaccion: { promedio: a.n_cal > 0 ? r1(a.suma_cal / a.n_cal) : null, satisfechosPct: pct(a.cal_4, a.n_cal), calificaciones: a.n_cal },
  recertificacion: { vigentes: a.cert_vigentes, porVencer: a.cert_por_vencer, vencidos: a.cert_vencidos },
});

/** ClickHouse devuelve UInt64 como texto: todo a número. */
const normalizar = (r: AgregadoMetricas): AgregadoMetricas =>
  ({ entity_id: r.entity_id, ...Object.fromEntries(CAMPOS_AGREGADO_METRICAS.map((c) => [c, Number(r[c])])) }) as AgregadoMetricas;

export const terminarMetricas = (
  rows: readonly AgregadoMetricas[],
  o: { opciones: OpcionesTableroPrograma; ventanas: VentanasPrograma; fuente: MetricasRetoResponse['fuente'] },
): MetricasRetoResponse => {
  const porEntidad = new Map(rows.map((r) => [r.entity_id, normalizar(r)]));
  const visibles = o.opciones.entidades.map((e) => ({ e, a: porEntidad.get(e.entityId) ?? agregadoMetricasVacio(e.entityId) }));
  const entidades: MetricasEntidad[] = visibles.map(({ e, a }) => ({ entityId: e.entityId, nombre: e.nombre, ...bloqueDe(a, e.servidores) }));
  const total = agregadoMetricasVacio('');
  for (const { a } of visibles) for (const c of CAMPOS_AGREGADO_METRICAS) total[c] += a[c];
  const servidores = visibles.reduce((s, v) => s + v.e.servidores, 0);
  return MetricasRetoResponse.parse({
    fuente: o.fuente,
    anio: o.opciones.anio,
    corte: new Date(o.ventanas.corte).toISOString(),
    totales: { ...bloqueDe(total, servidores), entidades: entidades.length },
    entidades,
    datosDeEjemplo: o.opciones.datosDeEjemplo ?? false,
  });
};
