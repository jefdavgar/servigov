import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ApoyoContentResponse } from '@servigov/contracts';
import { APOYO_RESPALDO } from '../domain/apoyo';
import type { Log } from './eventos';

/** `content/programa/apoyo.json` en la raíz del repo (lo escribe el equipo de contenido). */
export const APOYO_FILE = fileURLToPath(new URL('../../../../content/programa/apoyo.json', import.meta.url));

/**
 * Contenido del apoyo en vivo: el archivo si existe y cumple el contrato; si no, el respaldo
 * en código. Nunca lanza: el botón «Tengo un ciudadano exaltado» siempre debe responder.
 */
export async function loadApoyoContent(file: string = APOYO_FILE, log?: Pick<Log, 'warn'>): Promise<ApoyoContentResponse> {
  let raw: string;
  try {
    raw = await readFile(file, 'utf8');
  } catch {
    return APOYO_RESPALDO;
  }
  try {
    const r = ApoyoContentResponse.safeParse(JSON.parse(raw));
    if (r.success) return r.data;
    log?.warn({ archivo: file }, 'apoyo.json no cumple el contrato; se usa el respaldo');
  } catch {
    log?.warn({ archivo: file }, 'apoyo.json no es JSON válido; se usa el respaldo');
  }
  return APOYO_RESPALDO;
}
