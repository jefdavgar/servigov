import { z } from 'zod';
import { FuentesCroma, type FetchLike } from './croma';
import type { Fuentes } from './esquemas';
import { FuentesGuardadas, type ContenidoFuentes } from './guardada';

export type FuentesModo = 'real' | 'guardada';
export type EnvLike = Record<string, string | undefined>;

/** Vacío = no definido (así se comporta un `.env` con `CLAVE=`). */
const vacio = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const FuentesEnv = z.object({
  FUENTES_MODO: z.preprocess(vacio, z.enum(['real', 'guardada']).optional()),
  CROMA_API_KEY: z.preprocess(vacio, z.string().trim().optional()),
});

/** `FUENTES_MODO` manda; si no está, `real` con `CROMA_API_KEY` y `guardada` sin ella. */
export const resolverModoFuentes = (env: EnvLike): FuentesModo => {
  const e = FuentesEnv.parse(env);
  return e.FUENTES_MODO ?? (e.CROMA_API_KEY ? 'real' : 'guardada');
};

export interface CrearFuentesOpciones {
  env: EnvLike;
  modo?: FuentesModo;
  deps?: {
    fetch?: FetchLike;
    /** Carpeta de copias guardadas (por defecto `content/fuentes/`). */
    dir?: string;
    contenido?: ContenidoFuentes;
    onSaldo?: (creditos: number, ruta: string) => void;
  };
}

export const createFuentes = ({ env, modo, deps = {} }: CrearFuentesOpciones): Fuentes => {
  const m = modo ?? resolverModoFuentes(env);
  if (m === 'guardada') {
    return new FuentesGuardadas({
      ...(deps.dir ? { dir: deps.dir } : {}),
      ...(deps.contenido ? { contenido: deps.contenido } : {}),
    });
  }
  const apiKey = FuentesEnv.parse(env).CROMA_API_KEY;
  if (!apiKey) throw new Error('FUENTES_MODO=real necesita CROMA_API_KEY');
  return new FuentesCroma({
    apiKey,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
    // Por defecto el saldo se informa en consola: sin créditos, el modo guardado es la salida.
    onSaldo: deps.onSaldo ?? ((c, ruta) => console.info(`[croma] ${ruta}: quedan ${c} créditos`)),
  });
};
