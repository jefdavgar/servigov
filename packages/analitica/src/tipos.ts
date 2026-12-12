import { AnalyticsEvent, CRITERIA, type CriterionId } from '@servigov/contracts';
import { z } from 'zod';

/*
 * La analítica es una COPIA de solo lectura de la tabla `events` de Postgres (la fuente de
 * verdad). Guarda ids y puntajes, nunca correos ni nombres. Los puntajes de la mentora son
 * los que cuentan; los de la IA solo se usan para medir cuánto los ajusta la mentora.
 */

/** Fila plana (una por evento): la misma en memoria, en ClickHouse y en el corte de MotherDuck. */
export interface FilaEvento {
  evento_id: string;
  tipo: AnalyticsEvent['tipo'];
  /** ISO 8601 UTC con milisegundos. */
  creado_en: string;
  user_id: string;
  entity_id: string;
  route_id: string;
  unit_id: string;
  attempt_id: string;
  decision: '' | 'confirma' | 'ajusta';
  confianza: number | null;
  total_ia: number | null;
  total_final: number | null;
  ia_empatia: number | null;
  ia_claridad: number | null;
  ia_informacion_correcta: number | null;
  ia_cierre: number | null;
  mentora_empatia: number | null;
  mentora_claridad: number | null;
  mentora_informacion_correcta: number | null;
  mentora_cierre: number | null;
}

export const COLUMNAS: readonly (keyof FilaEvento)[] = [
  'evento_id', 'tipo', 'creado_en', 'user_id', 'entity_id', 'route_id', 'unit_id', 'attempt_id', 'decision',
  'confianza', 'total_ia', 'total_final',
  'ia_empatia', 'ia_claridad', 'ia_informacion_correcta', 'ia_cierre',
  'mentora_empatia', 'mentora_claridad', 'mentora_informacion_correcta', 'mentora_cierre',
];

export const colIa = (c: CriterionId) => `ia_${c}` as const;
export const colMentora = (c: CriterionId) => `mentora_${c}` as const;

/** Evento validado → fila. */
export const aFila = (e: AnalyticsEvent): FilaEvento => {
  const fila: FilaEvento = {
    evento_id: e.id,
    tipo: e.tipo,
    creado_en: new Date(e.creadoEn).toISOString(),
    user_id: e.userId,
    entity_id: e.entityId,
    route_id: 'routeId' in e.payload ? e.payload.routeId : '',
    unit_id: 'unitId' in e.payload ? e.payload.unitId : '',
    attempt_id: 'attemptId' in e.payload ? e.payload.attemptId : '',
    decision: '',
    confianza: null,
    total_ia: null,
    total_final: null,
    ia_empatia: null,
    ia_claridad: null,
    ia_informacion_correcta: null,
    ia_cierre: null,
    mentora_empatia: null,
    mentora_claridad: null,
    mentora_informacion_correcta: null,
    mentora_cierre: null,
  };
  if (e.tipo === 'practica_enviada') {
    fila.confianza = e.payload.confianza;
    fila.total_ia = e.payload.totalIa;
    for (const p of e.payload.puntajesIa) fila[colIa(p.criterio)] = p.puntaje;
  }
  if (e.tipo === 'practica_validada') {
    fila.decision = e.payload.decision;
    fila.total_ia = e.payload.totalIa;
    fila.total_final = e.payload.totalFinal;
    for (const p of e.payload.puntajes) {
      fila[colIa(p.criterio)] = p.ia;
      fila[colMentora(p.criterio)] = p.mentora;
    }
  }
  return fila;
};

export interface ResultadoRegistro {
  aceptados: number;
  /** Eventos que no pasan `AnalyticsEvent` (forma, tipo desconocido o datos personales). No se guardan. */
  descartados: { indice: number; motivo: string }[];
}

/** Separa válidos e inválidos. La analítica nunca rompe el flujo principal por un evento malo. */
export const validarLote = (eventos: readonly unknown[]): { filas: FilaEvento[]; resultado: ResultadoRegistro } => {
  const filas: FilaEvento[] = [];
  const descartados: ResultadoRegistro['descartados'] = [];
  eventos.forEach((e, indice) => {
    const r = AnalyticsEvent.safeParse(e);
    if (r.success) filas.push(aFila(r.data));
    else descartados.push({ indice, motivo: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  });
  return { filas, resultado: { aceptados: filas.length, descartados } };
};

// ---------- filtros y resultados del tablero /admin (D11/D13) ----------

export const FiltroTablero = z.object({
  entityId: z.string().min(1).optional(),
  routeId: z.string().min(1).optional(),
  /** ISO 8601, inclusive. */
  desde: z.iso.datetime({ offset: true }).optional(),
  hasta: z.iso.datetime({ offset: true }).optional(),
});
export type FiltroTablero = z.input<typeof FiltroTablero>;

export interface AvanceRuta {
  entityId: string;
  routeId: string;
  inscritos: number;
  leccionesCompletadas: number;
  /** Intentos que llegaron a la bandeja (con o sin propuesta de la IA). */
  practicasEnviadas: number;
  /** Intentos validados por una persona. */
  practicasValidadas: number;
  servidoresConValidacion: number;
  certificados: number;
  /** certificados / inscritos (0-1, 3 decimales); null sin inscritos. */
  avanceCertificacion: number | null;
}

export interface CriterioDebil {
  criterio: CriterionId;
  /** Promedio de la nota VALIDADA por la mentora (nunca la de la IA). 1 decimal; null sin datos. */
  promedioMentora: number | null;
  revisiones: number;
}

export interface TiempoValidacion {
  entityId: string;
  revisiones: number;
  promedioMinutos: number;
  /** Mediana baja (con n par, el menor de los dos centrales), igual que `quantileExactLow(0.5)`. */
  medianaMinutos: number;
  maximoMinutos: number;
}

export interface TasaAjuste {
  entityId: string;
  /** Revisiones con propuesta de la IA. */
  revisiones: number;
  ajustadas: number;
  /** ajustadas / revisiones (0-1, 3 decimales). */
  tasaAjuste: number | null;
  /** Promedio de (total mentora − total IA), 1 decimal: negativo = la IA puntuó de más. */
  deltaPromedio: number | null;
  /** Revisiones de intentos sin propuesta válida de la IA (la mentora calificó sola). */
  sinPropuesta: number;
}

export interface CertificadosMes {
  entityId: string;
  routeId: string;
  /** YYYY-MM (UTC). */
  mes: string;
  certificados: number;
}

export interface Analitica {
  readonly modo: 'memoria' | 'clickhouse';
  registrar(evento: unknown): Promise<ResultadoRegistro>;
  registrarLote(eventos: readonly unknown[]): Promise<ResultadoRegistro>;
  avancePorRuta(filtro?: FiltroTablero): Promise<AvanceRuta[]>;
  criteriosDebiles(filtro?: FiltroTablero): Promise<CriterioDebil[]>;
  tiempoHastaValidacion(filtro?: FiltroTablero): Promise<TiempoValidacion[]>;
  tasaDeAjuste(filtro?: FiltroTablero): Promise<TasaAjuste[]>;
  certificadosEmitidos(filtro?: FiltroTablero): Promise<CertificadosMes[]>;
  /** Todas las filas de una entidad (para el corte de MotherDuck). */
  filasDeEntidad(entityId: string): Promise<FilaEvento[]>;
  cerrar(): Promise<void>;
}

// ---------- agregados crudos (los que devuelve el SQL) y cómo se terminan ----------
// Memoria y ClickHouse producen los mismos agregados; el redondeo y los cocientes se
// hacen aquí, en TS, para que las dos variantes den exactamente lo mismo.

export interface AgregadoAvance {
  entity_id: string;
  route_id: string;
  inscritos: number;
  lecciones: number;
  enviadas: number;
  validadas: number;
  servidores_validados: number;
  certificados: number;
}
export interface AgregadoCriterio {
  criterio: string;
  suma: number;
  n: number;
}
export interface AgregadoTiempo {
  entity_id: string;
  n: number;
  suma_seg: number;
  p50_seg: number;
  max_seg: number;
}
export interface AgregadoAjuste {
  entity_id: string;
  con_propuesta: number;
  ajustadas: number;
  suma_delta: number;
  sin_propuesta: number;
}
export interface AgregadoCertificados {
  entity_id: string;
  route_id: string;
  mes: string;
  certificados: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const num = (x: unknown) => Number(x); // ClickHouse devuelve UInt64 como texto en JSON

export const terminarAvance = (rows: AgregadoAvance[]): AvanceRuta[] =>
  rows
    // Eventos sin ruta (sesiones, nivel subido, acceso…) no son una fila de avance por ruta.
    .filter((r) => r.route_id !== '')
    .map((r) => ({
      entityId: r.entity_id,
      routeId: r.route_id,
      inscritos: num(r.inscritos),
      leccionesCompletadas: num(r.lecciones),
      practicasEnviadas: num(r.enviadas),
      practicasValidadas: num(r.validadas),
      servidoresConValidacion: num(r.servidores_validados),
      certificados: num(r.certificados),
      avanceCertificacion: num(r.inscritos) > 0 ? r3(num(r.certificados) / num(r.inscritos)) : null,
    }))
    .sort((a, b) => a.entityId.localeCompare(b.entityId) || a.routeId.localeCompare(b.routeId));

export const terminarCriterios = (rows: AgregadoCriterio[]): CriterioDebil[] =>
  CRITERIA.map((criterio) => {
    const r = rows.find((x) => x.criterio === criterio);
    const n = r ? num(r.n) : 0;
    return { criterio, revisiones: n, promedioMentora: n > 0 ? r1(num(r!.suma) / n) : null };
  }).sort((a, b) => {
    // Más débil primero; sin datos al final; empate por el orden de la rúbrica.
    if (a.promedioMentora === null || b.promedioMentora === null) {
      return (a.promedioMentora === null ? 1 : 0) - (b.promedioMentora === null ? 1 : 0) || CRITERIA.indexOf(a.criterio) - CRITERIA.indexOf(b.criterio);
    }
    return a.promedioMentora - b.promedioMentora || CRITERIA.indexOf(a.criterio) - CRITERIA.indexOf(b.criterio);
  });

export const terminarTiempo = (rows: AgregadoTiempo[]): TiempoValidacion[] =>
  rows
    .filter((r) => num(r.n) > 0)
    .map((r) => ({
      entityId: r.entity_id,
      revisiones: num(r.n),
      promedioMinutos: r1(num(r.suma_seg) / num(r.n) / 60),
      medianaMinutos: r1(num(r.p50_seg) / 60),
      maximoMinutos: r1(num(r.max_seg) / 60),
    }))
    .sort((a, b) => a.entityId.localeCompare(b.entityId));

export const terminarAjuste = (rows: AgregadoAjuste[]): TasaAjuste[] =>
  rows
    .map((r) => {
      const n = num(r.con_propuesta);
      return {
        entityId: r.entity_id,
        revisiones: n,
        ajustadas: num(r.ajustadas),
        tasaAjuste: n > 0 ? r3(num(r.ajustadas) / n) : null,
        deltaPromedio: n > 0 ? r1(num(r.suma_delta) / n) : null,
        sinPropuesta: num(r.sin_propuesta),
      };
    })
    .sort((a, b) => a.entityId.localeCompare(b.entityId));

export const terminarCertificados = (rows: AgregadoCertificados[]): CertificadosMes[] =>
  rows
    .map((r) => ({ entityId: r.entity_id, routeId: r.route_id, mes: r.mes, certificados: num(r.certificados) }))
    .sort((a, b) => a.entityId.localeCompare(b.entityId) || a.routeId.localeCompare(b.routeId) || a.mes.localeCompare(b.mes));
