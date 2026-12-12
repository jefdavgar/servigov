import type { Id, VoicePurpose } from '@servigov/contracts';
import { getCaseContent } from './content';

export interface VoiceConfig {
  /** Voz de Sofía (`ELEVENLABS_VOICE_TUTOR`). */
  vozTutora: string | null;
  /** Voz por defecto de los ciudadanos simulados (`ELEVENLABS_VOICE_CITIZEN`). */
  vozCiudadano: string | null;
}

/** El token de un solo uso de ElevenLabs vence a los 15 minutos (documentación oficial). */
export const VOICE_TOKEN_TTL_MS = 15 * 60 * 1000;

/** Clase → voz de Sofía; práctica o diagnóstico → voz del caso o la del ciudadano por defecto. */
export const resolveVoiceId = (config: VoiceConfig, proposito: VoicePurpose, refId?: Id): string | null => {
  if (proposito === 'clase') return config.vozTutora;
  const delCaso = refId ? getCaseContent(refId)?.vozId : null;
  return delCaso ?? config.vozCiudadano;
};
