import type {
  SpeechToText,
  SpeechToTextInput,
  SpeechToTextResult,
  TextToSpeech,
  TextToSpeechInput,
  TextToSpeechResult,
  VoiceSessionIssuer,
  VoiceSessionResponse,
} from '@servigov/contracts';
import { resolveVoiceId, VOICE_TOKEN_TTL_MS, type VoiceConfig } from '../voice-config';

/*
 * Voz simulada, sin red:
 * - STT: si el «audio» es texto UTF-8 legible (útil para pruebas y para el front), lo devuelve;
 *   si no, una frase fija.
 * - TTS: un WAV de silencio (8 kHz, mono, 8 bits) de duración proporcional al texto.
 * - Sesión de voz: token falso con vencimiento de 15 min, igual que el real.
 */

export const MOCK_STT_TEXT = 'Buenos días, ¿en qué le puedo ayudar?';

const looksLikeText = (s: string) => s.length > 0 && !s.includes('�') && !/[\u0000-\u0008\u000E-\u001F]/.test(s);

export class MockSpeechToText implements SpeechToText {
  async transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult> {
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(input.audio).trim();
    return {
      texto: looksLikeText(decoded) ? decoded : MOCK_STT_TEXT,
      duracionMs: Math.round(input.audio.byteLength / 32), // ~16 kHz, 16 bits
    };
  }
}

/** WAV PCM de silencio. */
export const silentWav = (ms: number): Uint8Array => {
  const rate = 8000;
  const n = Math.max(1, Math.round((rate * ms) / 1000));
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true); // byte rate
  v.setUint16(32, 1, true); // block align
  v.setUint16(34, 8, true); // bits
  str(36, 'data');
  v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128); // silencio en 8 bits sin signo
  return new Uint8Array(buf);
};

export class MockTextToSpeech implements TextToSpeech {
  async synthesize(input: TextToSpeechInput): Promise<TextToSpeechResult> {
    return { audio: silentWav(Math.min(3000, 200 + input.texto.length * 20)), mimeType: 'audio/wav' };
  }
}

export class MockVoiceSessionIssuer implements VoiceSessionIssuer {
  constructor(
    private readonly config: VoiceConfig,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async issue(input: Parameters<VoiceSessionIssuer['issue']>[0]): Promise<VoiceSessionResponse> {
    return {
      proveedor: 'elevenlabs',
      token: `mock_${input.proposito}_${input.userId}`,
      expiraEn: new Date(this.now().getTime() + VOICE_TOKEN_TTL_MS).toISOString(),
      vozId: resolveVoiceId(this.config, input.proposito, input.refId),
    };
  }
}
