import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AnaliticaClickHouse, AnaliticaMemoria, createAnalitica, createExportador, resolverModoAnalitica, type AbrirDuckDB, type ClickHouseLike } from '../src';

const chFalso: ClickHouseLike = {
  command: async () => {},
  insert: async () => {},
  query: async () => ({ json: async <T,>() => [] as T[] }),
  close: async () => {},
};

describe('createAnalitica', () => {
  it('memoria sin CLICKHOUSE_URL (vacío cuenta como no definido); clickhouse con ella', async () => {
    expect(resolverModoAnalitica({})).toBe('memoria');
    expect(resolverModoAnalitica({ CLICKHOUSE_URL: ' ' })).toBe('memoria');
    expect(resolverModoAnalitica({ CLICKHOUSE_URL: 'https://ch.example:8443' })).toBe('clickhouse');
    expect(await createAnalitica({ env: {} })).toBeInstanceOf(AnaliticaMemoria);
    const ch = await createAnalitica({ env: { CLICKHOUSE_URL: 'https://ch.example:8443' }, deps: { clickhouse: chFalso } });
    expect(ch).toBeInstanceOf(AnaliticaClickHouse);
    expect(ch.modo).toBe('clickhouse');
  });

  it('el cliente real se crea sin conectarse (la conexión es perezosa)', async () => {
    const ch = await createAnalitica({ env: { CLICKHOUSE_URL: 'http://127.0.0.1:1', CLICKHOUSE_USER: 'u', CLICKHOUSE_PASSWORD: 'p' } });
    expect(ch.modo).toBe('clickhouse');
    await ch.cerrar();
  });
});

describe('createExportador', () => {
  it('sin MOTHERDUCK_TOKEN solo exporta el corte local', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'servigov-exp-'));
    const e = createExportador({ env: {}, analitica: new AnaliticaMemoria() });
    expect(e.subeAMotherDuck).toBe(false);
    const r = await e.exportar('ent-a', { dir, formato: 'csv' });
    expect(r).toMatchObject({ formato: 'csv', filas: 0, tabla: null });
    rmSync(dir, { recursive: true, force: true });
  });

  it('con MOTHERDUCK_TOKEN exporta y sube', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'servigov-exp-'));
    const rutas: string[] = [];
    const abrir: AbrirDuckDB = async (ruta) => {
      rutas.push(ruta);
      return { run: async () => {}, close: () => {} };
    };
    const e = createExportador({ env: { MOTHERDUCK_TOKEN: 't' }, analitica: new AnaliticaMemoria(), deps: { abrirDuckDB: abrir } });
    expect(e.subeAMotherDuck).toBe(true);
    const r = await e.exportar('ent-a', { dir });
    expect(r.tabla).toBe('servigov.main.corte_ent_a');
    expect(rutas).toEqual([':memory:', 'md:']);
    rmSync(dir, { recursive: true, force: true });
  });
});
