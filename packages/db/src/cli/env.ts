import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createDb, DEFAULT_PGLITE_DIR } from '../client';

/** Abre la base de los scripts: `DATABASE_URL` si existe; si no, PGlite en `PGLITE_DIR` o `.data/pglite`. */
export function openFromEnv() {
  const dotenv = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(dotenv)) process.loadEnvFile(dotenv);
  const databaseUrl = process.env.DATABASE_URL || undefined;
  const dataDir = process.env.PGLITE_DIR || DEFAULT_PGLITE_DIR;
  const handle = createDb({ databaseUrl, dataDir });
  const where = databaseUrl ? 'Postgres (DATABASE_URL)' : `PGlite en ${dataDir}`;
  return { handle, where };
}
