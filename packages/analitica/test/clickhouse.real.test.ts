import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AnaliticaClickHouse, AnaliticaMemoria, crearClienteClickHouse, type ClickHouseLike } from '../src';
import { EVENTOS } from './eventos';

/**
 * Prueba de humo contra un ClickHouse real. Se salta sola sin CLICKHOUSE_URL.
 * Usa entidades `humo-<marca>-*` y las borra al terminar, para no ensuciar el tablero.
 */
const dotenv = fileURLToPath(new URL('../../../.env', import.meta.url));
if (!process.env.CLICKHOUSE_URL && existsSync(dotenv)) process.loadEnvFile(dotenv);
const URL_CH = process.env.CLICKHOUSE_URL?.trim();

const marca = `humo-${Date.now()}`;
const aislar = (e: (typeof EVENTOS)[number]) => ({ ...e, id: `${marca}-${e.id}`, entityId: `${marca}-${e.entityId}` });

describe.skipIf(!URL_CH)('ClickHouse real (humo)', () => {
  let client: ClickHouseLike | undefined;

  afterAll(async () => {
    if (!client) return;
    await client.command({ query: `ALTER TABLE servigov.eventos DELETE WHERE startsWith(entity_id, '${marca}')` });
    await client.close();
  });

  it('crea la tabla, registra y las 5 consultas coinciden con la memoria', { timeout: 120_000 }, async () => {
    client = await crearClienteClickHouse({
      url: URL_CH!,
      username: process.env.CLICKHOUSE_USER,
      password: process.env.CLICKHOUSE_PASSWORD,
    });
    const ch = new AnaliticaClickHouse(client);
    const mem = new AnaliticaMemoria();
    const eventos = EVENTOS.map(aislar);

    expect((await ch.registrarLote(eventos)).aceptados).toBe(eventos.length);
    await mem.registrarLote(eventos);

    for (const entityId of [`${marca}-ent-a`, `${marca}-ent-b`]) {
      const f = { entityId };
      expect(await ch.avancePorRuta(f)).toEqual(await mem.avancePorRuta(f));
      expect(await ch.criteriosDebiles(f)).toEqual(await mem.criteriosDebiles(f));
      expect(await ch.tiempoHastaValidacion(f)).toEqual(await mem.tiempoHastaValidacion(f));
      expect(await ch.tasaDeAjuste(f)).toEqual(await mem.tasaDeAjuste(f));
      expect(await ch.certificadosEmitidos(f)).toEqual(await mem.certificadosEmitidos(f));
    }
  });
});
