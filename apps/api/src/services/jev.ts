import type { Decisiones } from '@servigov/decisiones';
import type { ReviewQueueItem } from '@servigov/contracts';
import { jevReasons } from '../domain/queue';
import type { Log } from './eventos';

export type QueueSuggestion = NonNullable<ReviewQueueItem['sugerencia']>;
type Input = Parameters<Decisiones['prioridadDeRevision']>[0];

/** Tope de espera por ítem: la bandeja nunca queda colgada esperando a Jev. */
export const JEV_TIMEOUT_MS = 4000;

/**
 * Sugerencia de Jev para la bandeja, con caché por intento y entrada (una pregunta por
 * intento mientras no cambie nada). Si Jev falla o tarda, devuelve undefined: la bandeja
 * sale igual, sin sugerencia. Nunca toca el intento.
 */
export function createQueueSuggester(decisiones: Decisiones, timeoutMs = JEV_TIMEOUT_MS) {
  const cache = new Map<string, QueueSuggestion>();
  return async function suggest(attemptId: string, input: Input, log: Log): Promise<QueueSuggestion | undefined> {
    const key = `${attemptId}|${input.certificadoSolicitado}|${input.totalAnterior}|${input.confianzaIa}`;
    const hit = cache.get(key);
    if (hit) return hit;
    let timer: NodeJS.Timeout | undefined;
    try {
      const s = await Promise.race([
        decisiones.prioridadDeRevision(input),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Jev tardó demasiado')), timeoutMs);
        }),
      ]);
      const out: QueueSuggestion = { prioridad: s.resultado, etiqueta: s.etiqueta, razones: jevReasons(s), vinculante: false };
      // Si Jev no respondió (error interno) no se guarda: se vuelve a intentar en la próxima carga.
      if (!s.error) cache.set(key, out);
      return out;
    } catch (err) {
      log.warn({ err }, 'Jev no respondió; la bandeja sale sin sugerencia');
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };
}
