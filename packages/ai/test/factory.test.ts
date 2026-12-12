import { VoiceSessionResponse } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import {
  ClaudeEvaluator,
  createAi,
  DEFAULT_MODEL_EVAL,
  DEFAULT_MODEL_FAST,
  MockEvaluator,
  resolveAiMode,
  VOICE_TOKEN_TTL_MS,
  type FetchLike,
} from '../src';
import { fakeClaude } from './fake-claude';

const now = () => new Date('2026-12-12T15:00:00.000Z');

describe('fábrica', () => {
  it('elige el modo según el entorno', () => {
    expect(resolveAiMode({})).toBe('mock');
    expect(resolveAiMode({ ANTHROPIC_API_KEY: '' })).toBe('mock'); // `.env` con la clave vacía
    expect(resolveAiMode({ ANTHROPIC_API_KEY: 'sk-ant-prueba' })).toBe('real');
    expect(resolveAiMode({ ANTHROPIC_API_KEY: 'sk-ant-prueba', AI_MODE: 'mock' })).toBe('mock');
    expect(resolveAiMode({ AI_MODE: 'real' })).toBe('real');
  });

  it('mock: sin llaves, todo simulado', () => {
    const ai = createAi({ env: {} });
    expect(ai.modo).toEqual({ llm: 'mock', voz: 'mock' });
    expect(ai.evaluator).toBeInstanceOf(MockEvaluator);
  });

  it('real: modelos por defecto (Haiku para Sofía/ciudadano, Sonnet para evaluar) y SDK oficial', () => {
    const ai = createAi({ env: { ANTHROPIC_API_KEY: 'sk-ant-prueba' } });
    expect(ai.modo).toEqual({ llm: 'real', voz: 'mock' });
    expect(ai.modelos).toEqual({ rapido: DEFAULT_MODEL_FAST, evaluador: DEFAULT_MODEL_EVAL });
    expect(DEFAULT_MODEL_FAST).toBe('claude-haiku-5-5');
    expect(DEFAULT_MODEL_EVAL).toBe('claude-sonnet-5-5');
    expect(ai.evaluator).toBeInstanceOf(ClaudeEvaluator);
  });

  it('real: respeta CLAUDE_MODEL_* y nunca acepta Fable', () => {
    const { client } = fakeClaude([]);
    const ai = createAi({ mode: 'real', env: { CLAUDE_MODEL_FAST: 'claude-haiku-4-5' }, deps: { claude: client } });
    expect(ai.modelos.rapido).toBe('claude-haiku-4-5');
    expect(() => createAi({ mode: 'real', env: { CLAUDE_MODEL_EVAL: 'claude-fable-5-2' }, deps: { claude: client } })).toThrow(/no permitido/);
  });

  it('la voz va aparte: con ELEVENLABS_API_KEY es real aunque Claude siga simulado', () => {
    const ai = createAi({ env: { ELEVENLABS_API_KEY: 'xi-prueba' } });
    expect(ai.modo).toEqual({ llm: 'mock', voz: 'real' });
    expect(ai.evaluator).toBeInstanceOf(MockEvaluator);
  });

  it('real sin ANTHROPIC_API_KEY ni cliente inyectado: error claro', () => {
    expect(() => createAi({ mode: 'real', env: {} })).toThrow(/ANTHROPIC_API_KEY/);
  });

  it('voz simulada: token de 15 min y voz según el propósito', async () => {
    const ai = createAi({ env: { ELEVENLABS_VOICE_TUTOR: 'voz-sofia', ELEVENLABS_VOICE_CITIZEN: 'voz-ciudadano' }, deps: { now } });
    const clase = VoiceSessionResponse.parse(await ai.voiceSession.issue({ userId: 'u1', proposito: 'clase' }));
    const practica = await ai.voiceSession.issue({ userId: 'u1', proposito: 'practica', refId: 'caso-prac-01' });
    expect(clase.vozId).toBe('voz-sofia');
    expect(practica.vozId).toBe('voz-ciudadano');
    expect(Date.parse(clase.expiraEn) - now().getTime()).toBe(VOICE_TOKEN_TTL_MS);
  });
});

describe('ElevenLabs real (fetch simulado)', () => {
  const llamadas: { url: string; init?: RequestInit }[] = [];
  const fetch: FetchLike = async (url, init) => {
    llamadas.push({ url, ...(init ? { init } : {}) });
    if (url.endsWith('/v1/single-use-token/realtime_scribe')) return Response.json({ token: 'sutkn_123' });
    if (url.endsWith('/v1/speech-to-text')) return Response.json({ text: ' Buenas tardes ', words: [{ end: 1.5 }] });
    if (url.includes('/v1/text-to-speech/')) return new Response(new Uint8Array([1, 2, 3]));
    return new Response('no', { status: 404 });
  };
  const { client } = fakeClaude([]);
  const ai = createAi({
    mode: 'real',
    env: { ELEVENLABS_API_KEY: 'xi-prueba', ELEVENLABS_VOICE_TUTOR: 'voz-sofia' },
    deps: { claude: client, fetch, now },
  });

  it('modo de voz real cuando hay ELEVENLABS_API_KEY', () => {
    expect(ai.modo).toEqual({ llm: 'real', voz: 'real' });
  });

  it('sesión de voz: token de un solo uso, la llave solo va en el encabezado del servidor', async () => {
    const r = VoiceSessionResponse.parse(await ai.voiceSession.issue({ userId: 'u1', proposito: 'clase' }));
    expect(r).toMatchObject({ proveedor: 'elevenlabs', token: 'sutkn_123', vozId: 'voz-sofia' });
    expect(JSON.stringify(r)).not.toContain('xi-prueba');
    const ultima = llamadas.at(-1)!;
    expect(ultima.init?.method).toBe('POST');
    expect((ultima.init?.headers as Record<string, string>)['xi-api-key']).toBe('xi-prueba');
  });

  it('STT y TTS', async () => {
    const stt = await ai.stt.transcribe({ audio: new Uint8Array([1]), mimeType: 'audio/webm' });
    expect(stt).toEqual({ texto: 'Buenas tardes', duracionMs: 1500 });
    const form = llamadas.at(-1)!.init!.body as FormData;
    expect(form.get('model_id')).toBe('scribe_v2');
    expect(form.get('language_code')).toBe('es');
    const tts = await ai.tts.synthesize({ texto: 'Hola', vozId: 'voz-sofia' });
    expect(tts.mimeType).toBe('audio/mpeg');
    expect(llamadas.at(-1)!.url).toContain('/v1/text-to-speech/voz-sofia');
    // Por defecto, el modelo rápido y MP3 de 64 kb/s (menos espera antes de que hable).
    expect(llamadas.at(-1)!.url).toContain('output_format=mp3_44100_64');
    expect(JSON.parse(String(llamadas.at(-1)!.init!.body))).toEqual({ text: 'Hola', model_id: 'eleven_flash_v2_5' });
  });

  it('error del proveedor se propaga (la API cae a chat)', async () => {
    const roto = createAi({ mode: 'real', env: { ELEVENLABS_API_KEY: 'x' }, deps: { claude: client, fetch: async () => new Response('', { status: 401 }) } });
    await expect(roto.voiceSession.issue({ userId: 'u', proposito: 'practica' })).rejects.toThrow(/401/);
  });
});
