import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AnaliticaClickHouse, AnaliticaMemoria, crearClienteClickHouse, type ClickHouseLike } from '../src';
import { EVENTOS } from './eventos';
import { AHORA, ENTIDADES_PROGRAMA, EVENTOS_PROGRAMA } from './programa-eventos';

/**
 * Prueba de humo contra un ClickHouse real. Se salta sola sin CLICKHOUSE_URL.
 * Usa entidades `humo-<marca>-*` y las borra al terminar, para no ensuciar el tablero.
 */
const dotenv = fileURLToPath(new URL('../../../.env', import.meta.url));
if (!process.env.CLICKHOUSE_URL && existsSync(dotenv)) process.loadEnvFile(dotenv);
const URL_CH = process.env.CLICKHOUSE_URL?.trim();

const marca = `humo-${Date.now()}`;
const aislar =
  (pre: string) =>
  <E extends { id: string; entityId: string }>(e: E): E => ({ ...e, id: `${pre}-${e.id}`, entityId: `${pre}-${e.entityId}` });
const nuevoCliente = () =>
  crearClienteClickHouse({ url: URL_CH!, username: process.env.CLICKHOUSE_USER, password: process.env.CLICKHOUSE_PASSWORD });

describe.skipIf(!URL_CH)('ClickHouse real (humo)', () => {
  let client: ClickHouseLike | undefined;

  afterAll(async () => {
    if (!client) return;
    // Borrado síncrono y verificado: no queda nada con la marca.
    await client.command({ query: `ALTER TABLE servigov.eventos DELETE WHERE startsWith(entity_id, '${marca}') SETTINGS mutations_sync = 2` });
    const r = await client.query({ query: 'SELECT count() AS n FROM servigov.eventos WHERE startsWith(entity_id, {m:String})', query_params: { m: marca }, format: 'JSONEachRow' });
    const [fila] = await r.json<{ n: string }>();
    await client.close();
    expect(Number(fila?.n)).toBe(0);
  });

  it('crea la tabla, registra y las 5 consultas coinciden con la memoria', { timeout: 120_000 }, async () => {
    client = await nuevoCliente();
    const ch = new AnaliticaClickHouse(client);
    const mem = new AnaliticaMemoria();
    const eventos = EVENTOS.map(aislar(marca));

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

  it('migración idempotente y tablero del programa igual a la memoria', { timeout: 120_000 }, async () => {
    client ??= await nuevoCliente();
    // Dos procesos que preparan la tabla: el segundo no falla (IF NOT EXISTS).
    const otro = await nuevoCliente();
    await new AnaliticaClickHouse(otro).preparar();
    await otro.close();

    const ch = new AnaliticaClickHouse(client);
    const mem = new AnaliticaMemoria();
    // Sub-prefijo propio: las entidades del humo anterior (`<marca>-ent-a`) no se mezclan.
    const pre = `${marca}-prog`;
    const eventos = EVENTOS_PROGRAMA.map(aislar(pre));
    expect((await ch.registrarLote(eventos)).aceptados).toBe(eventos.length);
    await mem.registrarLote(eventos);

    const entidades = ENTIDADES_PROGRAMA.map((e) => ({ ...e, entityId: `${pre}-${e.entityId}` }));
    for (const o of [
      { anio: 2026, ahora: AHORA, entidades, puntos: 20 },
      { anio: 2025, ahora: AHORA, entidades, puntos: 20 },
      { anio: 2026, ahora: AHORA, entidades: [entidades[1]!], puntos: 3 },
    ]) {
      const [c, m] = [await ch.tableroPrograma(o), await mem.tableroPrograma(o)];
      expect({ ...c, fuente: 'memoria' }).toEqual(m);
    }
    // Una muestra de los números a mano (programa.test.ts) también en ClickHouse
    const t = await ch.tableroPrograma({ anio: 2026, ahora: AHORA, entidades, puntos: 20 });
    expect(t.totales).toMatchObject({ accesoPct: 13.3, usoPct: 62.5, recurrenciaPct: 40, graduadosVigentes: 4 });
    expect(t.habilidades.map((h) => h.porNivel)).toEqual([[6, 1, 1], [7, 1, 0], [7, 0, 1]]);
    expect(await ch.filasDeEntidad(`${pre}-ent-a`)).toEqual(await mem.filasDeEntidad(`${pre}-ent-a`));
  });
});
