// Servicios con E/S (base de datos, correo, IA, voz). Se arman aquí y se inyectan en buildApp.
import { createAnalitica } from '@servigov/analitica';
import { createDecisiones } from '@servigov/decisiones';
import { createFuentes } from '@servigov/fuentes';
import { createDb, createRepos, DEFAULT_PGLITE_DIR, type DbHandle } from '@servigov/db';
import type { AppDeps } from '../deps';
import type { Env } from '../env';
import { createAiServices, type AiImplementations } from './ai';
import { AudioCache } from './audio-cache';
import { createMensajero } from './mensajeria';
import { crearTranscriptor } from './transcripcion';

export interface Services {
  deps: AppDeps;
  db: DbHandle;
}

/** Base desde el entorno: Postgres con DATABASE_URL; si no, PGlite en PGLITE_DIR o `.data/pglite`. */
export async function createServices(env: Env, ai: AiImplementations = {}): Promise<Services> {
  const db = createDb({ databaseUrl: env.DATABASE_URL, dataDir: env.PGLITE_DIR ?? DEFAULT_PGLITE_DIR });
  await db.migrate();
  const deps: AppDeps = {
    repos: createRepos(db.db),
    mailer: createMensajero(env),
    ai: createAiServices(process.env, ai),
    audios: new AudioCache(),
    analitica: await createAnalitica({ env: process.env }),
    decisiones: await createDecisiones({ env: process.env }),
    fuentes: createFuentes({ env: process.env }),
    now: () => new Date(),
  };
  const transcriptor = crearTranscriptor(process.env);
  if (transcriptor) deps.transcriptor = transcriptor;
  return { deps, db };
}
