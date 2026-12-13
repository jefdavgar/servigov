import { voiceAudioUrl, type Case, type ChatMessage, type Mode } from '@servigov/contracts';
import type { AppDeps } from '../deps';

type Log = { warn: (obj: object, msg: string) => void };

/** Si ElevenLabs no contesta en este tiempo, el turno sigue sin audio. */
export const TTS_TIMEOUT_MS = 15_000;

/** Voz de quien habla: Sofía → voz de la tutora; ciudadano → la del caso o la de los ciudadanos. */
export function vozDe(deps: AppDeps, role: ChatMessage['role'], caso?: Pick<Case, 'vozId'> | null): string | null {
  if (role === 'sofia') return deps.ai.voces.tutora;
  if (role === 'ciudadano') return caso?.vozId ?? deps.ai.voces.ciudadano;
  return null;
}

/** Solo nombre y estado del error: nunca el texto, la llave ni la respuesta del proveedor. */
const resumenError = (err: unknown) => ({
  error: err instanceof Error ? err.name : typeof err,
  ...(err && typeof err === 'object' && 'status' in err && typeof err.status === 'number' ? { status: err.status } : {}),
});

const conTope = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('Tiempo agotado'), { name: 'TtsTimeout' })), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });

/**
 * Respuesta hablada: en un turno por voz, sintetiza lo que dicen Sofía y el ciudadano y les pone
 * `audioUrl` (solo en la respuesta: la transcripción guardada no lleva audio). Por chat nunca
 * sintetiza. Si la voz falla, el mensaje sale sin audio: el texto basta.
 */
export async function conVoz(
  deps: AppDeps,
  log: Log,
  input: { userId: string; modo: Mode; mensajes: ChatMessage[]; caso?: Pick<Case, 'vozId'> | null },
): Promise<ChatMessage[]> {
  const tts = deps.ai.tts;
  if (input.modo !== 'voz' || !tts) return input.mensajes;
  return Promise.all(
    input.mensajes.map(async (m) => {
      if (!m.isAi || !m.texto.trim()) return m;
      const vozId = vozDe(deps, m.role, input.caso);
      if (!vozId) {
        log.warn({ role: m.role }, 'Sin voz configurada; la respuesta sale sin audio');
        return m;
      }
      if (tts.stream) {
        // El turno responde ya; el audio se genera mientras el navegador lo pide y empieza a sonar
        // con las primeras partes (unos 300 ms) en vez de esperar el archivo completo.
        const fuente = conTope(tts.stream({ texto: m.texto, vozId }), TTS_TIMEOUT_MS);
        const id = deps.audios.putEnVivo(input.userId, fuente, 'audio/mpeg', (err) =>
          log.warn({ role: m.role, ...resumenError(err) }, 'No se pudo sintetizar la respuesta; sigue sin audio'),
        );
        return { ...m, audioUrl: voiceAudioUrl(id) };
      }
      try {
        const r = await conTope(tts.synthesize({ texto: m.texto, vozId }), TTS_TIMEOUT_MS);
        const id = deps.audios.put(input.userId, r.audio, r.mimeType);
        if (!id) {
          log.warn({ role: m.role, bytes: r.audio.byteLength }, 'Audio vacío o demasiado grande; la respuesta sale sin audio');
          return m;
        }
        return { ...m, audioUrl: voiceAudioUrl(id) };
      } catch (err) {
        log.warn({ role: m.role, ...resumenError(err) }, 'No se pudo sintetizar la respuesta; sigue sin audio');
        return m;
      }
    }),
  );
}
