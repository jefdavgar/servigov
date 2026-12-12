import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { COLUMNAS, type Analitica, type FilaEvento } from './tipos';

/*
 * MotherDuck: SOLO exportación. Primero un corte local de una entidad (Parquet con DuckDB,
 * o CSV si DuckDB no está); después, si hay MOTHERDUCK_TOKEN, se sube ese archivo a una
 * tabla de MotherDuck para análisis puntual. Nada vuelve de MotherDuck a la app.
 */

export type FormatoCorte = 'parquet' | 'csv';

/** Tipos DuckDB de cada columna del corte (Parquet tipado, no todo texto). */
export const TIPOS_DUCKDB: Record<keyof FilaEvento, string> = {
  evento_id: 'VARCHAR',
  tipo: 'VARCHAR',
  creado_en: 'TIMESTAMPTZ',
  user_id: 'VARCHAR',
  entity_id: 'VARCHAR',
  route_id: 'VARCHAR',
  unit_id: 'VARCHAR',
  attempt_id: 'VARCHAR',
  decision: 'VARCHAR',
  confianza: 'DOUBLE',
  total_ia: 'UTINYINT',
  total_final: 'UTINYINT',
  ia_empatia: 'UTINYINT',
  ia_claridad: 'UTINYINT',
  ia_informacion_correcta: 'UTINYINT',
  ia_cierre: 'UTINYINT',
  mentora_empatia: 'UTINYINT',
  mentora_claridad: 'UTINYINT',
  mentora_informacion_correcta: 'UTINYINT',
  mentora_cierre: 'UTINYINT',
  case_id: 'VARCHAR',
  sesion_id: 'VARCHAR',
  sesion_tipo: 'VARCHAR',
  dispositivo: 'VARCHAR',
  puntaje: 'UTINYINT',
  habilidad: 'VARCHAR',
  nivel: 'UTINYINT',
  aciertos: 'USMALLINT',
  total_preguntas: 'USMALLINT',
  ejercicio: 'VARCHAR',
  completado: 'UTINYINT',
  ayudo: 'UTINYINT',
  report_id: 'VARCHAR',
  categoria: 'VARCHAR',
  riesgo: 'UTINYINT',
  activity_id: 'VARCHAR',
};

const celda = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const aCsv = (filas: readonly FilaEvento[]): string =>
  [COLUMNAS.join(','), ...filas.map((f) => COLUMNAS.map((c) => celda(f[c])).join(','))].join('\n') + '\n';

/** Ruta para SQL de DuckDB: barras normales y comillas escapadas. */
export const rutaSql = (p: string): string => `'${resolve(p).replace(/\\/g, '/').replace(/'/g, "''")}'`;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'entidad';

/** Conexión DuckDB mínima (la real es `DuckDBConnection` de `@duckdb/node-api`). */
export interface DuckLike {
  run(sql: string): Promise<unknown>;
  close(): void | Promise<void>;
}
export type AbrirDuckDB = (ruta: string, config?: Record<string, string>) => Promise<DuckLike>;

/** DuckDB real si `@duckdb/node-api` carga en esta máquina; si no, null (se exporta CSV). */
export const abrirDuckDBLocal: AbrirDuckDB = async (ruta, config) => {
  const { DuckDBInstance } = await import('@duckdb/node-api');
  const inst = await DuckDBInstance.create(ruta, config);
  const con = await inst.connect();
  return {
    run: (sql) => con.run(sql),
    close: () => {
      con.closeSync();
      inst.closeSync();
    },
  };
};

export interface CorteResultado {
  archivo: string;
  formato: FormatoCorte;
  filas: number;
}

/**
 * Escribe el corte de una entidad en `dir`. Parquet con DuckDB (por defecto); si DuckDB no
 * carga, o se pide `csv`, queda CSV. Solo ids y puntajes, como la tabla de analítica.
 */
export const exportarCorte = async (
  analitica: Pick<Analitica, 'filasDeEntidad'>,
  entidadId: string,
  opciones: { dir: string; formato?: FormatoCorte; abrirDuckDB?: AbrirDuckDB | null; ahora?: Date },
): Promise<CorteResultado> => {
  const filas = await analitica.filasDeEntidad(entidadId);
  mkdirSync(opciones.dir, { recursive: true });
  const fecha = (opciones.ahora ?? new Date()).toISOString().slice(0, 10).replace(/-/g, '');
  const base = join(opciones.dir, `corte_${slug(entidadId)}_${fecha}`);
  const csv = `${base}.csv`;
  writeFileSync(csv, aCsv(filas), 'utf8');
  if ((opciones.formato ?? 'parquet') === 'csv') return { archivo: csv, formato: 'csv', filas: filas.length };

  const abrir = opciones.abrirDuckDB === undefined ? abrirDuckDBLocal : opciones.abrirDuckDB;
  let duck: DuckLike | null = null;
  try {
    if (!abrir) throw new Error('DuckDB desactivado');
    duck = await abrir(':memory:');
  } catch {
    return { archivo: csv, formato: 'csv', filas: filas.length }; // sin DuckDB: CSV
  }
  try {
    const parquet = `${base}.parquet`;
    const columnas = COLUMNAS.map((c) => `'${c}': '${TIPOS_DUCKDB[c]}'`).join(', ');
    await duck.run(
      `COPY (SELECT * FROM read_csv(${rutaSql(csv)}, header = true, columns = {${columnas}})) TO ${rutaSql(parquet)} (FORMAT parquet)`,
    );
    rmSync(csv);
    return { archivo: parquet, formato: 'parquet', filas: filas.length };
  } finally {
    await duck.close();
  }
};

/**
 * Sube un corte a MotherDuck (docs: conexión `md:` con `motherduck_token` en la config de
 * `DuckDBInstance.create`, y `CREATE OR REPLACE TABLE … AS SELECT * FROM '<archivo>'`).
 * Reemplaza la tabla `corte_<entidad>` de la base indicada.
 */
export const subirCorteAMotherDuck = async (opciones: {
  token: string;
  corte: CorteResultado;
  entidadId: string;
  baseDatos?: string;
  abrirDuckDB?: AbrirDuckDB;
}): Promise<{ tabla: string; filas: number }> => {
  if (!opciones.token) throw new Error('Subir a MotherDuck necesita MOTHERDUCK_TOKEN');
  const db = slug(opciones.baseDatos ?? 'servigov');
  const tabla = `${db}.main.corte_${slug(opciones.entidadId)}`;
  const lector =
    opciones.corte.formato === 'parquet' ? `read_parquet(${rutaSql(opciones.corte.archivo)})` : `read_csv(${rutaSql(opciones.corte.archivo)}, header = true)`;
  const abrir = opciones.abrirDuckDB ?? abrirDuckDBLocal;
  const md = await abrir('md:', { motherduck_token: opciones.token, custom_user_agent: 'servigov-analitica' });
  try {
    await md.run(`CREATE DATABASE IF NOT EXISTS ${db}`);
    await md.run(`CREATE OR REPLACE TABLE ${tabla} AS SELECT * FROM ${lector}`);
  } finally {
    await md.close();
  }
  return { tabla, filas: opciones.corte.filas };
};
