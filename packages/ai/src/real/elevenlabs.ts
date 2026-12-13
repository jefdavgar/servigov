import type {
  SpeechToText,
  SpeechToTextInput,
  SpeechToTextResult,
  TextToSpeech,
  TextToSpeechInput,
  TextToSpeechStream,
  TextToSpeechResult,
  VoiceSessionIssuer,
  VoiceSessionResponse,
} from '@servigov/contracts';
import { resolveVoiceId, VOICE_TOKEN_TTL_MS, type VoiceConfig } from '../voice-config';

/*
 * ElevenLabs por HTTP (API REST oficial, ver README). La llave (`xi-api-key`) solo vive
 * aquí, en el servidor; el navegador recibe un token de un solo uso de 15 minutos.
 */

export const ELEVENLABS_BASE_URL = 'https://api.elevenlabs.io';
/** MP3 de 64 kb/s: la mitad de bytes que el de 128 (por defecto) y suficiente para voz. */
export const TTS_FORMATO = 'mp3_44100_64';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ElevenLabsConfig extends VoiceConfig {
  apiKey: string;
  /** `ELEVENLABS_STT_MODEL`, por defecto `scribe_v2`. */
  modeloStt: string;
  /** `ELEVENLABS_TTS_MODEL`, por defecto `eleven_flash_v2_5` (≈0,75 s contra ≈1,2 s de multilingual_v2). */
  modeloTts: string;
  fetch?: FetchLike;
  now?: () => Date;
}

export class VoiceProviderError extends Error {
  constructor(
    readonly status: number,
    readonly operacion: 'stt' | 'tts' | 'token',
  ) {
    super(`ElevenLabs respondió ${status} en ${operacion}`);
    this.name = 'VoiceProviderError';
  }
}

const fetchOf = (c: ElevenLabsConfig): FetchLike => c.fetch ?? ((i, init) => fetch(i, init));

/** «es-CO» → «es» (ISO 639-1, lo que pide la API). */
const isoLanguage = (bcp47: string | undefined): string => (bcp47 ?? 'es-CO').split('-')[0]!.toLowerCase();

export class ElevenLabsSpeechToText implements SpeechToText {
  constructor(private readonly config: ElevenLabsConfig) {}

  async transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult> {
    const form = new FormData();
    form.append('model_id', this.config.modeloStt);
    form.append('language_code', isoLanguage(input.idioma));
    form.append('file', new Blob([input.audio as Uint8Array<ArrayBuffer>], { type: input.mimeType }), 'audio');
    const res = await fetchOf(this.config)(`${ELEVENLABS_BASE_URL}/v1/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': this.config.apiKey },
      body: form,
    });
    if (!res.ok) throw new VoiceProviderError(res.status, 'stt');
    const body = (await res.json()) as { text?: unknown; words?: { end?: number }[] };
    const fin = Array.isArray(body.words) ? body.words.at(-1)?.end : undefined;
    return {
      texto: typeof body.text === 'string' ? body.text.trim() : '',
      ...(typeof fin === 'number' ? { duracionMs: Math.round(fin * 1000) } : {}),
    };
  }
}

export class ElevenLabsTextToSpeech implements TextToSpeech {
  constructor(private readonly config: ElevenLabsConfig) {}

  async synthesize(input: TextToSpeechInput): Promise<TextToSpeechResult> {
    const url = `${ELEVENLABS_BASE_URL}/v1/text-to-speech/${encodeURIComponent(input.vozId)}?output_format=${TTS_FORMATO}`;
    const res = await fetchOf(this.config)(url, {
      method: 'POST',
      headers: { 'xi-api-key': this.config.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ text: input.texto, model_id: this.config.modeloTts }),
    });
    if (!res.ok) throw new VoiceProviderError(res.status, 'tts');
    return { audio: new Uint8Array(await res.arrayBuffer()), mimeType: 'audio/mpeg' };
  }

  /** `POST …/stream`: los primeros bytes llegan en unos 300 ms, mucho antes que el audio completo. */
  async stream(input: TextToSpeechInput): Promise<TextToSpeechStream> {
    const url = `${ELEVENLABS_BASE_URL}/v1/text-to-speech/${encodeURIComponent(input.vozId)}/stream?output_format=${TTS_FORMATO}`;
    const res = await fetchOf(this.config)(url, {
      method: 'POST',
      headers: { 'xi-api-key': this.config.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ text: input.texto, model_id: this.config.modeloTts }),
    });
    if (!res.ok || !res.body) throw new VoiceProviderError(res.status, 'tts');
    return { partes: leerPartes(res.body), mimeType: 'audio/mpeg' };
  }
}

async function* leerPartes(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const lector = body.getReader();
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) return;
      if (value && value.byteLength) yield value;
    }
  } finally {
    lector.releaseLock();
  }
}

/**
 * Token de un solo uso para transcripción en tiempo real desde el navegador
 * (`POST /v1/single-use-token/realtime_scribe`). Vence a los 15 minutos y se consume al usarlo.
 */
export class ElevenLabsVoiceSessionIssuer implements VoiceSessionIssuer {
  constructor(private readonly config: ElevenLabsConfig) {}

  async issue(input: Parameters<VoiceSessionIssuer['issue']>[0]): Promise<VoiceSessionResponse> {
    const now = (this.config.now ?? (() => new Date()))();
    const res = await fetchOf(this.config)(`${ELEVENLABS_BASE_URL}/v1/single-use-token/realtime_scribe`, {
      method: 'POST',
      headers: { 'xi-api-key': this.config.apiKey },
    });
    if (!res.ok) throw new VoiceProviderError(res.status, 'token');
    const body = (await res.json()) as { token?: unknown };
    if (typeof body.token !== 'string' || body.token.length === 0) throw new VoiceProviderError(res.status, 'token');
    return {
      proveedor: 'elevenlabs',
      token: body.token,
      expiraEn: new Date(now.getTime() + VOICE_TOKEN_TTL_MS).toISOString(),
      vozId: resolveVoiceId(this.config, input.proposito, input.refId),
    };
  }
}
