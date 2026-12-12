import { describe, expect, it } from 'vitest';
import { AnaliticaClickHouse, AnaliticaMemoria, COLUMNAS, CONSULTAS, DDL, TABLA, type ClickHouseLike, type FiltroTablero } from '../src';
import { CON_CORREO, EVENTOS } from './eventos';

/**
 * Doble de ClickHouse: guarda lo que recibe y, para cada consulta, devuelve los agregados
 * crudos que produciría el SQL (calculados con la variante en memoria, como texto donde
 * ClickHouse devuelve UInt64 como texto). Así se prueba el SQL enviado y que las dos
 * variantes terminan igual.
 */
const doble = (memoria: AnaliticaMemoria) => {
  const comandos: string[] = [];
  const inserciones: { table: string; values: Record<string, unknown>[]; format: string }[] = [];
  const consultas: { query: string; query_params: Record<string, unknown> }[] = [];
  const filtroDe = (p: Record<string, unknown>): FiltroTablero => ({
    ...(p.entidad ? { entityId: String(p.entidad) } : {}),
    ...(p.ruta ? { routeId: String(p.ruta) } : {}),
    ...(p.desde && p.desde !== '1970-01-01 00:00:00.000' ? { desde: `${String(p.desde).replace(' ', 'T')}Z` } : {}),
    ...(p.hasta && p.hasta !== '2299-12-31 23:59:59.999' ? { hasta: `${String(p.hasta).replace(' ', 'T')}Z` } : {}),
  });
  const comoTexto = (rows: object[]) =>
    rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v])));
  const client: ClickHouseLike = {
    command: async ({ query }) => void comandos.push(query),
    insert: async (p) => void inserciones.push(p),
    query: async ({ query, query_params }) => {
      consultas.push({ query, query_params });
      const f = filtroDe(query_params);
      const rows =
        query === CONSULTAS.avance ? memoria.agregadosAvance(f)
        : query === CONSULTAS.criterios ? memoria.agregadosCriterios(f)
        : query === CONSULTAS.tiempo ? memoria.agregadosTiempo(f)
        : query === CONSULTAS.ajuste ? memoria.agregadosAjuste(f)
        : query === CONSULTAS.certificados ? memoria.agregadosCertificados(f)
        : (await memoria.filasDeEntidad(String(query_params.entidad))).map((x) => ({ ...x, creado_en: x.creado_en.replace('T', ' ').replace('Z', '') }));
      return { json: async <T,>() => comoTexto(rows) as T[] };
    },
    close: async () => {},
  };
  return { client, comandos, inserciones, consultas };
};

const preparar = async () => {
  const memoria = new AnaliticaMemoria();
  await memoria.registrarLote(EVENTOS);
  const d = doble(memoria);
  return { memoria, ch: new AnaliticaClickHouse(d.client), ...d };
};

describe('DDL de ClickHouse (sql/001_eventos.sql)', () => {
  it('crea base y tabla ReplacingMergeTree con todas las columnas de la fila', () => {
    expect(DDL).toHaveLength(2);
    expect(DDL[0]).toMatch(/^CREATE DATABASE IF NOT EXISTS servigov$/);
    expect(DDL[1]).toContain(`CREATE TABLE IF NOT EXISTS ${TABLA}`);
    expect(DDL[1]).toContain('ENGINE = ReplacingMergeTree(copiado_en)');
    expect(DDL[1]).toContain('ORDER BY (entity_id, tipo, evento_id)');
    for (const c of COLUMNAS) expect(DDL[1]).toMatch(new RegExp(`\\b${c}\\s+`));
    expect(DDL[1]).not.toMatch(/email|correo|nombre/i);
  });
});

describe('AnaliticaClickHouse con cliente simulado', () => {
  it('crea la tabla una vez e inserta por lote en JSONEachRow; descarta inválidos', async () => {
    const { ch, comandos, inserciones } = await preparar();
    const r = await ch.registrarLote([...EVENTOS, CON_CORREO]);
    await ch.registrar(EVENTOS[0]);
    expect(r.aceptados).toBe(EVENTOS.length);
    expect(r.descartados).toHaveLength(1);
    expect(comandos).toEqual([...DDL]);
    expect(inserciones).toHaveLength(2);
    expect(inserciones[0]!.table).toBe('servigov.eventos');
    expect(inserciones[0]!.format).toBe('JSONEachRow');
    expect(inserciones[0]!.values).toHaveLength(EVENTOS.length);
    expect(inserciones[0]!.values[0]).toMatchObject({ evento_id: 'ev-1', creado_en: '2026-12-01 10:00:00.000', entity_id: 'ent-a', route_id: 'r1' });
    expect(Object.keys(inserciones[0]!.values[0]!).sort()).toEqual([...COLUMNAS].sort());
  });

  it('un lote sin eventos válidos no toca ClickHouse', async () => {
    const { ch, comandos, inserciones } = await preparar();
    expect((await ch.registrarLote([CON_CORREO])).aceptados).toBe(0);
    expect(comandos).toHaveLength(0);
    expect(inserciones).toHaveLength(0);
  });

  it('las consultas usan FINAL, parámetros con tipo y el filtro por defecto', async () => {
    const { ch, consultas } = await preparar();
    await ch.avancePorRuta();
    await ch.criteriosDebiles({ entityId: 'ent-a', desde: '2026-12-01T00:00:00Z' });
    expect(consultas[0]!.query_params).toEqual({ entidad: '', ruta: '', desde: '1970-01-01 00:00:00.000', hasta: '2299-12-31 23:59:59.999' });
    expect(consultas[1]!.query_params).toMatchObject({ entidad: 'ent-a', desde: '2026-12-01 00:00:00.000' });
    for (const q of Object.values(CONSULTAS)) {
      expect(q).toContain('FROM servigov.eventos FINAL');
      expect(q).toContain('{entidad:String}');
    }
  });

  it('criterios débiles leen solo las notas de la mentora', () => {
    expect(CONSULTAS.criterios).toContain("tipo = 'practica_validada'");
    expect(CONSULTAS.criterios).toMatch(/mentora_informacion_correcta/);
    expect(CONSULTAS.criterios).not.toMatch(/\bia_(empatia|claridad|informacion_correcta|cierre)\b/);
  });

  it('tiempo: une propuesta y validación por intento y usa la mediana baja', () => {
    expect(CONSULTAS.tiempo).toContain("tipo = 'practica_enviada'");
    expect(CONSULTAS.tiempo).toContain("tipo = 'practica_validada'");
    expect(CONSULTAS.tiempo).toContain('USING (attempt_id)');
    expect(CONSULTAS.tiempo).toContain('quantileExactLow(0.5)');
  });

  it('mismos resultados que la variante en memoria', async () => {
    const { ch, memoria } = await preparar();
    const filtros: FiltroTablero[] = [{}, { entityId: 'ent-a' }, { routeId: 'r1' }, { desde: '2027-01-01T00:00:00Z' }];
    for (const f of filtros) {
      expect(await ch.avancePorRuta(f)).toEqual(await memoria.avancePorRuta(f));
      expect(await ch.criteriosDebiles(f)).toEqual(await memoria.criteriosDebiles(f));
      expect(await ch.tiempoHastaValidacion(f)).toEqual(await memoria.tiempoHastaValidacion(f));
      expect(await ch.tasaDeAjuste(f)).toEqual(await memoria.tasaDeAjuste(f));
      expect(await ch.certificadosEmitidos(f)).toEqual(await memoria.certificadosEmitidos(f));
    }
    expect(await ch.filasDeEntidad('ent-a')).toEqual(await memoria.filasDeEntidad('ent-a'));
  });
});
