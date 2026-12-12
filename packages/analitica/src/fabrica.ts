import { z } from 'zod';
import { AnaliticaClickHouse, crearClienteClickHouse, type ClickHouseLike } from './clickhouse';
import { AnaliticaMemoria } from './memoria';
import { exportarCorte, subirCorteAMotherDuck, type AbrirDuckDB, type CorteResultado, type FormatoCorte } from './motherduck';
import type { Analitica } from './tipos';

export type EnvLike = Record<string, string | undefined>;
const opt = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional());

export const AnaliticaEnv = z.object({
  CLICKHOUSE_URL: opt,
  CLICKHOUSE_USER: opt,
  CLICKHOUSE_PASSWORD: opt,
  MOTHERDUCK_TOKEN: opt,
});

/** `clickhouse` si hay `CLICKHOUSE_URL`; si no, `memoria`. */
export const resolverModoAnalitica = (env: EnvLike): Analitica['modo'] =>
  AnaliticaEnv.parse(env).CLICKHOUSE_URL ? 'clickhouse' : 'memoria';

export const createAnalitica = async ({ env, deps = {} }: { env: EnvLike; deps?: { clickhouse?: ClickHouseLike } }): Promise<Analitica> => {
  const e = AnaliticaEnv.parse(env);
  if (!e.CLICKHOUSE_URL) return new AnaliticaMemoria();
  const client =
    deps.clickhouse ??
    (await crearClienteClickHouse({
      url: e.CLICKHOUSE_URL,
      ...(e.CLICKHOUSE_USER ? { username: e.CLICKHOUSE_USER } : {}),
      ...(e.CLICKHOUSE_PASSWORD ? { password: e.CLICKHOUSE_PASSWORD } : {}),
    }));
  return new AnaliticaClickHouse(client);
};

export interface ExportadorCortes {
  /** true si hay MOTHERDUCK_TOKEN: `exportar` además sube el corte. */
  readonly subeAMotherDuck: boolean;
  exportar(entidadId: string, opciones: { dir: string; formato?: FormatoCorte }): Promise<CorteResultado & { tabla: string | null }>;
}

/** Corte local siempre; subida a MotherDuck solo con `MOTHERDUCK_TOKEN`. */
export const createExportador = ({
  env,
  analitica,
  deps = {},
}: {
  env: EnvLike;
  analitica: Pick<Analitica, 'filasDeEntidad'>;
  deps?: { abrirDuckDB?: AbrirDuckDB };
}): ExportadorCortes => {
  const token = AnaliticaEnv.parse(env).MOTHERDUCK_TOKEN;
  return {
    subeAMotherDuck: Boolean(token),
    async exportar(entidadId, opciones) {
      const corte = await exportarCorte(analitica, entidadId, { ...opciones, ...(deps.abrirDuckDB ? { abrirDuckDB: deps.abrirDuckDB } : {}) });
      if (!token) return { ...corte, tabla: null };
      const { tabla } = await subirCorteAMotherDuck({ token, corte, entidadId, ...(deps.abrirDuckDB ? { abrirDuckDB: deps.abrirDuckDB } : {}) });
      return { ...corte, tabla };
    },
  };
};
