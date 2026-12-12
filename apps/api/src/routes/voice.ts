import type { FastifyInstance } from 'fastify';
import { endpoints, VoiceSessionQuery, VoiceSessionResponse } from '@servigov/contracts';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';

/**
 * Credencial de voz de corta duración para el navegador. La llave de ElevenLabs nunca sale
 * del servidor; en modo simulado la credencial es falsa y va marcada (`simulada: true`).
 * Si la voz falla, el front sigue por chat.
 */
export async function voiceRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get(endpoints.voiceSession.path, { preHandler: requireRole() }, async (req): Promise<VoiceSessionResponse> => {
    const user = currentUser(req);
    const query = parseInput(VoiceSessionQuery, req.query);
    try {
      const cred = await deps.ai.voiceSession.issue({ userId: user.id, proposito: query.proposito, ...(query.refId ? { refId: query.refId } : {}) });
      // Solo los campos del contrato: nada más del proveedor llega al navegador.
      const { proveedor, token, expiraEn, vozId } = VoiceSessionResponse.parse(cred);
      return { proveedor, token, expiraEn, vozId, simulada: deps.ai.modoVoz === 'mock' };
    } catch (err) {
      req.log.warn({ err }, 'No se pudo emitir la credencial de voz');
      throw new HttpError(503, 'voz_no_disponible', 'La voz no está disponible ahora; sigue por chat');
    }
  });
}
