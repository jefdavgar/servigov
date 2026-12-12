import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { abrirDuckDBLocal, AnaliticaMemoria, COLUMNAS, exportarCorte, subirCorteAMotherDuck, type AbrirDuckDB } from '../src';
import { EVENTOS } from './eventos';

const dir = mkdtempSync(join(tmpdir(), 'servigov-corte-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const ahora = new Date('2026-12-12T15:00:00Z');

const analitica = async () => {
  const a = new AnaliticaMemoria();
  await a.registrarLote(EVENTOS);
  return a;
};

describe('exportarCorte (local, sin red)', () => {
  it('escribe Parquet tipado con DuckDB y lo lee de vuelta', async () => {
    const corte = await exportarCorte(await analitica(), 'ent-a', { dir, ahora });
    expect(corte).toEqual({ archivo: join(dir, 'corte_ent_a_20261212.parquet'), formato: 'parquet', filas: 11 });
    expect(existsSync(corte.archivo.replace('.parquet', '.csv'))).toBe(false);

    const { DuckDBInstance } = await import('@duckdb/node-api');
    const db = await DuckDBInstance.create(':memory:');
    const con = await db.connect();
    const ruta = corte.archivo.replace(/\\/g, '/');
    const r = await con.runAndReadAll(
      `SELECT count(*)::INTEGER AS n, count(DISTINCT entity_id)::INTEGER AS entidades, avg(mentora_informacion_correcta) AS inf, typeof(any_value(creado_en)) AS t FROM read_parquet('${ruta}')`,
    );
    expect(r.getRowObjectsJson()[0]).toEqual({ n: 11, entidades: 1, inf: 60, t: 'TIMESTAMP WITH TIME ZONE' });
    con.closeSync();
    db.closeSync();
  });

  it('sin DuckDB (o si se pide) deja CSV con solo ids y puntajes', async () => {
    const corte = await exportarCorte(await analitica(), 'ent-b', { dir, ahora, abrirDuckDB: null });
    expect(corte.formato).toBe('csv');
    const csv = readFileSync(corte.archivo, 'utf8').trim().split('\n');
    expect(csv[0]).toBe(COLUMNAS.join(','));
    expect(csv).toHaveLength(1 + 4);
    expect(csv.join('\n')).not.toContain('@');
    const pedido = await exportarCorte(await analitica(), 'ent-b', { dir, ahora, formato: 'csv' });
    expect(pedido.formato).toBe('csv');
  });
});

describe('subirCorteAMotherDuck (DuckDB simulado)', () => {
  it('abre md: con el token en la config y reemplaza la tabla del corte', async () => {
    const llamadas: { ruta: string; config?: Record<string, string>; sql: string[] } = { ruta: '', sql: [] };
    const abrir: AbrirDuckDB = async (ruta, config) => {
      llamadas.ruta = ruta;
      if (config) llamadas.config = config;
      return { run: async (sql) => void llamadas.sql.push(sql), close: () => {} };
    };
    const r = await subirCorteAMotherDuck({
      token: 'md-token',
      entidadId: 'ent-a',
      corte: { archivo: 'C:\\cortes\\corte_ent_a.parquet', formato: 'parquet', filas: 11 },
      abrirDuckDB: abrir,
    });
    expect(r).toEqual({ tabla: 'servigov.main.corte_ent_a', filas: 11 });
    expect(llamadas.ruta).toBe('md:');
    expect(llamadas.config).toEqual({ motherduck_token: 'md-token', custom_user_agent: 'servigov-analitica' });
    expect(llamadas.sql[0]).toBe('CREATE DATABASE IF NOT EXISTS servigov');
    expect(llamadas.sql[1]).toMatch(/^CREATE OR REPLACE TABLE servigov\.main\.corte_ent_a AS SELECT \* FROM read_parquet\('C:\/cortes\/corte_ent_a\.parquet'\)$/);
  });

  it('sin token no intenta conectarse', async () => {
    await expect(
      subirCorteAMotherDuck({ token: '', entidadId: 'x', corte: { archivo: 'a.csv', formato: 'csv', filas: 0 }, abrirDuckDB: abrirDuckDBLocal }),
    ).rejects.toThrow(/MOTHERDUCK_TOKEN/);
  });
});
