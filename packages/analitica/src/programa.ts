import { META_ANUAL_GRADUADOS, ProgramDashboardResponse, SKILLS, type EntityProgramRow, type Skill } from '@servigov/contracts';

/*
 * Tablero del programa «Cuidadores de la Confianza» (docs/specs.md §Programa, punto 6).
 * Memoria y ClickHouse producen los mismos agregados crudos por entidad (`AgregadoPrograma`);
 * los cocientes, la meta y el estado se terminan aquí, igual para las dos variantes.
 */

export interface EntidadPrograma {
  entityId: string;
  nombre: string;
  /** Servidores registrados (denominador del acceso y de la meta; sale de Postgres). */
  servidores: number;
}

export interface OpcionesTableroPrograma {
  anio: number;
  ahora: Date | string;
  entidades: readonly EntidadPrograma[];
  /** Puntos de atención visibles (sale de Postgres). */
  puntos: number;
  datosDeEjemplo?: boolean;
}

const DIA = 24 * 60 * 60 * 1000;
/** Colombia no tiene horario de verano: medianoche en Bogotá = 05:00 UTC. */
export const DESFASE_BOGOTA_MS = 5 * 60 * 60 * 1000;
export const ZONA_HORARIA = 'America/Bogota';
/** Semanas en 30 días (para sesiones por semana). */
export const SEMANAS_EN_30_DIAS = 4.3;

export interface VentanasPrograma {
  /** 1-ene 00:00 en Bogotá (ms). */
  inicio: number;
  /** 31-dic 23:59:59.999 en Bogotá (ms). */
  fin: number;
  /** min(ahora, fin): todo lo posterior se ignora. */
  corte: number;
  /** Fracción del año transcurrida al corte (0-1). */
  fraccion: number;
  /** Límite inferior EXCLUSIVO de «últimos 30 días». */
  desde30: number;
  /** Límite inferior EXCLUSIVO de «últimos 12 meses» (certificado vigente). */
  desde12m: number;
}

export const ventanasPrograma = (anio: number, ahora: Date): VentanasPrograma => {
  const inicio = Date.UTC(anio, 0, 1) + DESFASE_BOGOTA_MS;
  const siguiente = Date.UTC(anio + 1, 0, 1) + DESFASE_BOGOTA_MS;
  const hasta = Math.min(ahora.getTime(), siguiente);
  const corte = Math.min(hasta, siguiente - 1);
  const fraccion = Math.min(1, Math.max(0, (hasta - inicio) / (siguiente - inicio)));
  const d12 = new Date(corte);
  d12.setUTCMonth(d12.getUTCMonth() - 12);
  return { inicio, fin: siguiente - 1, corte, fraccion, desde30: corte - 30 * DIA, desde12m: d12.getTime() };
};

/** Lo que necesita la consulta (memoria y ClickHouse): entidades y límites en ms. */
export interface ParametrosPrograma {
  entidades: readonly string[];
  corte: number;
  desde30: number;
  desde12m: number;
  inicio: number;
}

export const parametrosPrograma = (o: OpcionesTableroPrograma): { ventanas: VentanasPrograma; parametros: ParametrosPrograma } => {
  const ventanas = ventanasPrograma(o.anio, new Date(o.ahora));
  const { corte, desde30, desde12m, inicio } = ventanas;
  return { ventanas, parametros: { entidades: o.entidades.map((e) => e.entityId), corte, desde30, desde12m, inicio } };
};

/** Lunes (AAAA-MM-DD) de la semana ISO en hora de Bogotá; igual que `toMonday(t, 'America/Bogota')`. */
export const lunesBogota = (ms: number): string => {
  const local = new Date(ms - DESFASE_BOGOTA_MS);
  const dia = (local.getUTCDay() + 6) % 7; // lunes = 0
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dia)).toISOString().slice(0, 10);
};

/** ceil(10 % × servidores), sin el error de coma flotante de 0,1 × 30 = 3,0000000000000004. */
export const metaDeEntidad = (servidores: number): number => Math.ceil(Math.round(servidores * META_ANUAL_GRADUADOS * 1e6) / 1e6);

/** Agregados crudos por entidad (lo que devuelve `sql/consultas/tablero_programa.sql`). */
export interface AgregadoPrograma {
  entity_id: string;
  con_acceso: number;
  activos: number;
  recurrentes: number;
  sesiones_30d: number;
  suma_satisfaccion: number;
  n_satisfaccion: number;
  graduados: number;
  tecnica_1: number;
  tecnica_2: number;
  tecnica_3: number;
  socioemocional_1: number;
  socioemocional_2: number;
  socioemocional_3: number;
  estrategica_1: number;
  estrategica_2: number;
  estrategica_3: number;
  apoyo_usos: number;
  apoyo_respondidos: number;
  apoyo_si: number;
  reportes_enviados: number;
  reportes_convertidos: number;
  reportes_riesgo: number;
}

export const CAMPOS_AGREGADO_PROGRAMA = [
  'con_acceso', 'activos', 'recurrentes', 'sesiones_30d', 'suma_satisfaccion', 'n_satisfaccion', 'graduados',
  'tecnica_1', 'tecnica_2', 'tecnica_3', 'socioemocional_1', 'socioemocional_2', 'socioemocional_3',
  'estrategica_1', 'estrategica_2', 'estrategica_3',
  'apoyo_usos', 'apoyo_respondidos', 'apoyo_si', 'reportes_enviados', 'reportes_convertidos', 'reportes_riesgo',
] as const satisfies readonly Exclude<keyof AgregadoPrograma, 'entity_id'>[];
type Campo = (typeof CAMPOS_AGREGADO_PROGRAMA)[number];

export const agregadoVacio = (entity_id: string): AgregadoPrograma =>
  ({ entity_id, ...Object.fromEntries(CAMPOS_AGREGADO_PROGRAMA.map((c) => [c, 0])) }) as AgregadoPrograma;

const r1 = (x: number) => Math.round(x * 10) / 10;
/** Porcentaje 0-100 con 1 decimal (tope 100); null sin denominador. */
const pct = (n: number, d: number): number | null => (d > 0 ? r1(Math.min(100, (n / d) * 100)) : null);

type Metricas = Omit<EntityProgramRow, 'entityId' | 'nombre' | 'estado'>;

const metricas = (a: AgregadoPrograma, servidores: number, meta: number): Metricas => ({
  servidores,
  accesoPct: pct(a.con_acceso, servidores),
  usoPct: pct(a.activos, a.con_acceso),
  recurrenciaPct: pct(a.recurrentes, a.activos),
  sesionesPorSemana: a.activos > 0 ? r1(a.sesiones_30d / a.activos / SEMANAS_EN_30_DIAS) : null,
  satisfaccion: a.n_satisfaccion > 0 ? r1(a.suma_satisfaccion / a.n_satisfaccion) : null,
  graduadosVigentes: a.graduados,
  meta,
  avanceMetaPct: pct(a.graduados, meta),
});

/**
 * en_meta: graduados ≥ meta. en_camino: graduados ≥ 50 % de lo esperado a la fecha (meta × fracción
 * del año). rezagada: por debajo, o sin servidores registrados (meta 0: no hay a quién graduar).
 */
export const estadoDeEntidad = (graduados: number, meta: number, fraccion: number): EntityProgramRow['estado'] => {
  if (meta === 0) return 'rezagada';
  if (graduados >= meta) return 'en_meta';
  return graduados >= 0.5 * meta * fraccion ? 'en_camino' : 'rezagada';
};

const sumar = (xs: AgregadoPrograma[]): AgregadoPrograma => {
  const t = agregadoVacio('');
  for (const x of xs) for (const c of CAMPOS_AGREGADO_PROGRAMA) t[c] += x[c];
  return t;
};

/** ClickHouse devuelve UInt64 como texto: todo a número. */
const normalizar = (r: AgregadoPrograma): AgregadoPrograma =>
  ({ entity_id: r.entity_id, ...Object.fromEntries(CAMPOS_AGREGADO_PROGRAMA.map((c) => [c, Number(r[c])])) }) as AgregadoPrograma;

export const terminarPrograma = (
  rows: readonly AgregadoPrograma[],
  o: { opciones: OpcionesTableroPrograma; ventanas: VentanasPrograma; fuente: ProgramDashboardResponse['fuente'] },
): ProgramDashboardResponse => {
  const porEntidad = new Map(rows.map((r) => [r.entity_id, normalizar(r)]));
  const visibles = o.opciones.entidades.map((e) => ({ e, a: porEntidad.get(e.entityId) ?? agregadoVacio(e.entityId) }));

  const entidades: EntityProgramRow[] = visibles.map(({ e, a }) => {
    const meta = metaDeEntidad(e.servidores);
    return { entityId: e.entityId, nombre: e.nombre, ...metricas(a, e.servidores, meta), estado: estadoDeEntidad(a.graduados, meta, o.ventanas.fraccion) };
  });

  const total = sumar(visibles.map((v) => v.a));
  const servidores = entidades.reduce((s, e) => s + e.servidores, 0);
  const meta = entidades.reduce((s, e) => s + e.meta, 0);
  const nivel = (h: Skill, n: 1 | 2 | 3) => total[`${h}_${n}` as Campo];

  return ProgramDashboardResponse.parse({
    fuente: o.fuente,
    anio: o.opciones.anio,
    corte: new Date(o.ventanas.corte).toISOString(),
    metaAnual: META_ANUAL_GRADUADOS,
    totales: { ...metricas(total, servidores, meta), entidades: entidades.length, puntos: o.opciones.puntos },
    entidades,
    habilidades: SKILLS.map((h) => ({ habilidad: h, dominioPromedio: null, porNivel: [nivel(h, 1), nivel(h, 2), nivel(h, 3)] })),
    apoyoEnVivo: { usos: total.apoyo_usos, ayudoPct: pct(total.apoyo_si, total.apoyo_respondidos) },
    reportes: {
      nuevos: Math.max(0, total.reportes_enviados - total.reportes_convertidos),
      convertidosEnCaso: total.reportes_convertidos,
      conRiesgo: total.reportes_riesgo,
    },
    datosDeEjemplo: o.opciones.datosDeEjemplo ?? false,
  });
};
