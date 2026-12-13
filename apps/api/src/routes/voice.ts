import { Readable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import { endpoints, VOICE_AUDIO_PATH, VoiceSessionQuery, VoiceSessionResponse, VoiceTranscribeRequest, type VoiceTranscribeResponse } from '@servigov/contracts';
import { contextoDe } from '../services/transcripcion';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';

/**
 * Credencial de voz de corta duración para el navegador. La llave de ElevenLabs nunca sale
 * del servidor; en modo simulado la credencial es falsa y va marcada (`simulada: true`).
 * Si la voz falla, el front sigue por chat.
 */
export async function voiceRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get(endpoints.voiceSession.path, { preHandler: requireRole() }, async (req, reply): Promise<VoiceSessionResponse> => {
    const user = currentUser(req);
    const query = parseInput(VoiceSessionQuery, req.query);
    // El token es de un solo uso: cada llamada pide uno nuevo y nadie lo guarda en caché.
    reply.header('cache-control', 'no-store');
    try {
      const cred = await deps.ai.voiceSession.issue({ userId: user.id, proposito: query.proposito, ...(query.refId ? { refId: query.refId } : {}) });
      // Solo los campos del contrato: nada más del proveedor llega al navegador.
      const { proveedor, token, expiraEn, vozId } = VoiceSessionResponse.parse(cred);
      return { proveedor, token, expiraEn, vozId, simulada: deps.ai.modoVoz === 'mock' };
    } catch (err) {
      req.log.warn({ error: err instanceof Error ? err.name : typeof err }, 'No se pudo emitir la credencial de voz');
      throw new HttpError(503, 'voz_no_disponible', 'La voz no está disponible ahora; sigue por chat');
    }
  });

  /**
   * Segunda pasada de un turno de voz: Gemini transcribe el audio completo con el contexto del caso.
   * Sin transcriptor, o si falla, responde `texto: null` y el navegador usa el texto en vivo.
   * El audio se descarta al responder.
   */
  app.post(endpoints.voiceTranscribe.path, { preHandler: requireRole(), bodyLimit: 4 * 1024 * 1024 }, async (req): Promise<VoiceTranscribeResponse> => {
    const body = parseInput(VoiceTranscribeRequest, req.body);
    if (!deps.transcriptor) return { texto: null };
    const pcm = new Uint8Array(Buffer.from(body.audioBase64, 'base64'));
    if (pcm.byteLength < 3200) return { texto: null };
    const t0 = Date.now();
    const texto = await deps.transcriptor.transcribir({ pcm, contexto: contextoDe(body.refId, body.ultimo), ...(body.borrador ? { borrador: body.borrador } : {}) });
    // Solo tiempos y tamaños: nunca el contenido.
    const motivo = texto === null ? ((deps.transcriptor as { ultimoError?: string | null }).ultimoError ?? 'desconocido') : null;
    req.log.info(
      { ms: Date.now() - t0, segundos: Math.round(pcm.byteLength / 3200) / 10, ok: texto !== null, motivo, palabrasVivo: body.borrador?.split(/\s+/).length ?? 0, palabras: texto?.split(/\s+/).length ?? 0 },
      'Segunda pasada de voz',
    );
    return { texto };
  });

  /**
   * Audio de una respuesta hablada (Sofía o ciudadano simulado). Exige sesión y que el audio sea
   * de esa persona (403 si es de otra); vencido o inexistente, 404. Nunca se guarda en la base.
   */
  app.get(VOICE_AUDIO_PATH, { preHandler: requireRole() }, async (req, reply) => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const r = deps.audios.get(id, user.id);
    if (r.estado === 'no_encontrado') throw new HttpError(404, 'audio_no_encontrado', 'Ese audio ya no está disponible; el texto sigue en la conversación');
    if (r.estado === 'ajeno') throw new HttpError(403, 'sin_permiso', 'Ese audio no es tuyo');
    const enVivo = r.entry.enVivo;
    if (enVivo) {
      // Todavía se está generando. Con `Range` (Safari) se espera el archivo completo; si no, se
      // entrega por partes y empieza a sonar con lo primero que llega.
      if (req.headers.range) {
        const audio = await enVivo.listo;
        if (!audio) throw new HttpError(502, 'audio_no_disponible', 'No se pudo generar el audio; el texto sigue en la conversación');
        return reply
          .header('content-type', r.entry.mimeType)
          .header('content-length', audio.byteLength)
          .header('cache-control', 'private, no-store')
          .header('x-content-type-options', 'nosniff')
          .send(Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength));
      }
      if (!(await enVivo.primera())) throw new HttpError(502, 'audio_no_disponible', 'No se pudo generar el audio; el texto sigue en la conversación');
      return reply
        .header('content-type', r.entry.mimeType)
        .header('cache-control', 'private, no-store')
        .header('x-content-type-options', 'nosniff')
        .send(Readable.from(enVivo.leer()));
    }
    return reply
      .header('content-type', r.entry.mimeType)
      .header('content-length', r.entry.audio.byteLength)
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .send(Buffer.from(r.entry.audio.buffer, r.entry.audio.byteOffset, r.entry.audio.byteLength));
  });
}
