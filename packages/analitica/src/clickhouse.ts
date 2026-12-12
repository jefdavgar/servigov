import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { MetricasRetoResponse, ProgramDashboardResponse } from '@servigov/contracts';
import { parametrosMetricas, terminarMetricas, type AgregadoMetricas } from './metricas-reto';
import { parametrosPrograma, terminarPrograma, type AgregadoPrograma, type OpcionesTableroPrograma } from './programa';
import {
  COLUMNAS_NUMERICAS,
  FiltroTablero,
  terminarAjuste,
  terminarAvance,
  terminarCertificados,
  terminarCriterios,
  terminarTiempo,
  validarLote,
  type AgregadoAjuste,
  type AgregadoAvance,
  type AgregadoCertificados,
  type AgregadoCriterio,
  type AgregadoTiempo,
  type Analitica,
  type FilaEvento,
  type ResultadoRegistro,
} from './tipos';

/** Lo que se usa de `@clickhouse/client` (y lo que imita el doble de pruebas). */
export interface ClickHouseLike {
  command(params: { query: string }): Promise<unknown>;
  insert(params: { table: string; values: Record<string, unknown>[]; format: 'JSONEachRow' }): Promise<unknown>;
  query(params: { query: string; query_params: Record<string, unknown>; format: 'JSONEachRow' }): Promise<{ json<T>(): Promise<T[]> }>;
  close(): Promise<void>;
}

export const TABLA = 'servigov.eventos';

const sql = (archivo: string): string => readFileSync(fileURLToPath(new URL(`../sql/${archivo}`, import.meta.url)), 'utf8');

/** DDL en `sql/00N_*.sql` (en orden), separado en sentencias. Todo idempotente (`IF NOT EXISTS`). */
export const DDL: readonly string[] = ['001_eventos.sql', '002_programa.sql']
  .flatMap((archivo) => sql(archivo).split(/;\s*(?:\r?\n|$)/))
  .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
  .filter(Boolean);

export const CONSULTAS = {
  avance: sql('consultas/avance_por_ruta.sql'),
  criterios: sql('consultas/criterios_debiles.sql'),
  tiempo: sql('consultas/tiempo_hasta_validacion.sql'),
  ajuste: sql('consultas/tasa_de_ajuste.sql'),
  certificados: sql('consultas/certificados_emitidos.sql'),
  filas: sql('consultas/filas_de_entidad.sql'),
  programa: sql('consultas/tablero_programa.sql'),
  metricas: sql('consultas/metricas_reto.sql'),
} as const;

/** ISO → «YYYY-MM-DD HH:MM:SS.sss» (UTC), el formato de DateTime64 sin ajustes del servidor. */
export const aFechaClickHouse = (iso: string): string => new Date(iso).toISOString().replace('T', ' ').replace('Z', '');
const deFechaClickHouse = (s: string): string => new Date(`${s.replace(' ', 'T')}Z`).toISOString();

export const parametros = (filtro: FiltroTablero = {}) => {
  const f = FiltroTablero.parse(filtro);
  return {
    entidad: f.entityId ?? '',
    ruta: f.routeId ?? '',
    desde: aFechaClickHouse(f.desde ?? '1970-01-01T00:00:00.000Z'),
    hasta: aFechaClickHouse(f.hasta ?? '2299-12-31T23:59:59.999Z'),
  };
};

export class AnaliticaClickHouse implements Analitica {
  readonly modo = 'clickhouse' as const;
  private listo: Promise<void> | null = null;

  constructor(
    private readonly client: ClickHouseLike,
    private readonly opciones: { crearTabla?: boolean } = {},
  ) {}

  /** Crea base y tabla si no existen (una vez por proceso). */
  preparar(): Promise<void> {
    this.listo ??= (async () => {
      if (this.opciones.crearTabla === false) return;
      for (const query of DDL) await this.client.command({ query });
    })();
    return this.listo;
  }

  async registrar(evento: unknown): Promise<ResultadoRegistro> {
    return this.registrarLote([evento]);
  }

  /** Una sola inserción por lote. */
  async registrarLote(eventos: readonly unknown[]): Promise<ResultadoRegistro> {
    const { filas, resultado } = validarLote(eventos);
    if (filas.length === 0) return resultado;
    await this.preparar();
    await this.client.insert({
      table: TABLA,
      format: 'JSONEachRow',
      values: filas.map((f) => ({ ...f, creado_en: aFechaClickHouse(f.creado_en) })),
    });
    return resultado;
  }

  private async consultar<T>(query: string, query_params: Record<string, unknown>): Promise<T[]> {
    await this.preparar();
    const r = await this.client.query({ query, query_params, format: 'JSONEachRow' });
    return r.json<T>();
  }

  async avancePorRuta(filtro?: FiltroTablero) {
    return terminarAvance(await this.consultar<AgregadoAvance>(CONSULTAS.avance, parametros(filtro)));
  }
  async criteriosDebiles(filtro?: FiltroTablero) {
    return terminarCriterios(await this.consultar<AgregadoCriterio>(CONSULTAS.criterios, parametros(filtro)));
  }
  async tiempoHastaValidacion(filtro?: FiltroTablero) {
    return terminarTiempo(await this.consultar<AgregadoTiempo>(CONSULTAS.tiempo, parametros(filtro)));
  }
  async tasaDeAjuste(filtro?: FiltroTablero) {
    return terminarAjuste(await this.consultar<AgregadoAjuste>(CONSULTAS.ajuste, parametros(filtro)));
  }
  async certificadosEmitidos(filtro?: FiltroTablero) {
    return terminarCertificados(await this.consultar<AgregadoCertificados>(CONSULTAS.certificados, parametros(filtro)));
  }
  async filasDeEntidad(entityId: string): Promise<FilaEvento[]> {
    const filas = await this.consultar<FilaEvento>(CONSULTAS.filas, { entidad: entityId });
    const n = (x: unknown) => (x === null || x === undefined ? null : Number(x));
    return filas.map((f) => ({
      ...f,
      creado_en: deFechaClickHouse(f.creado_en),
      ...Object.fromEntries(COLUMNAS_NUMERICAS.map((c) => [c, n(f[c])])),
    }));
  }

  async tableroPrograma(opciones: OpcionesTableroPrograma): Promise<ProgramDashboardResponse> {
    const { ventanas, parametros: p } = parametrosPrograma(opciones);
    const fecha = (ms: number) => aFechaClickHouse(new Date(ms).toISOString());
    const rows =
      p.entidades.length === 0
        ? []
        : await this.consultar<AgregadoPrograma>(CONSULTAS.programa, {
            entidades: [...p.entidades],
            corte: fecha(p.corte),
            desde30: fecha(p.desde30),
            desde12m: fecha(p.desde12m),
            inicio: fecha(p.inicio),
          });
    return terminarPrograma(rows, { opciones, ventanas, fuente: this.modo });
  }
  async metricasReto(opciones: OpcionesTableroPrograma): Promise<MetricasRetoResponse> {
    const { ventanas, parametros: p } = parametrosMetricas(opciones);
    const fecha = (ms: number) => aFechaClickHouse(new Date(ms).toISOString());
    const rows =
      p.entidades.length === 0
        ? []
        : await this.consultar<AgregadoMetricas>(CONSULTAS.metricas, {
            entidades: [...p.entidades],
            corte: fecha(p.corte),
            desde7: fecha(p.desde7),
            desde14: fecha(p.desde14),
            desde21: fecha(p.desde21),
            desde30: fecha(p.desde30),
            desde12m: fecha(p.desde12m),
            vence_hasta: fecha(p.venceHasta),
            inicio: fecha(p.inicio),
          });
    return terminarMetricas(rows, { opciones, ventanas, fuente: this.modo });
  }
  async cerrar(): Promise<void> {
    await this.client.close();
  }
}

/** Cliente real. Import dinámico: sin ClickHouse configurado no se carga el paquete. */
export const crearClienteClickHouse = async (config: { url: string; username?: string; password?: string }): Promise<ClickHouseLike> => {
  const { createClient } = await import('@clickhouse/client');
  const c = createClient({
    url: config.url,
    ...(config.username ? { username: config.username } : {}),
    ...(config.password ? { password: config.password } : {}),
    application: 'servigov-analitica',
  });
  return {
    command: (p) => c.command(p),
    insert: (p) => c.insert(p),
    query: async (p) => {
      const rs = await c.query(p);
      return { json: <T>() => rs.json<T>() as Promise<T[]> };
    },
    close: () => c.close(),
  };
};
