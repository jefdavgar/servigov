import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAi } from '../src';

/**
 * Humo contra ElevenLabs real: sintetiza una frase con la voz del ciudadano, la transcribe de
 * vuelta y pide la credencial de un solo uso para el navegador. Se salta sin ELEVENLABS_API_KEY.
 */
const dotenv = fileURLToPath(new URL('../../../.env', import.meta.url));
if (!process.env.ELEVENLABS_API_KEY && existsSync(dotenv)) process.loadEnvFile(dotenv);
const llave = process.env.ELEVENLABS_API_KEY?.trim();

describe.skipIf(!llave)('humo: ElevenLabs real', () => {
  it('voz → texto → voz y credencial de corta duración', { timeout: 90_000 }, async () => {
    const ai = createAi({ mode: 'mock', env: { ...process.env, AI_MODE: 'mock' } });
    expect(ai.modo.voz).toBe('real');

    const vozId = process.env.ELEVENLABS_VOICE_CITIZEN?.trim();
    expect(vozId, 'falta ELEVENLABS_VOICE_CITIZEN').toBeTruthy();
    const frase = 'Buenos días, necesito un certificado de estratificación para mi casa en Kennedy.';
    const audio = await ai.tts.synthesize({ texto: frase, vozId: vozId! });
    expect(audio.audio.byteLength).toBeGreaterThan(10_000);

    const texto = await ai.stt.transcribe({ audio: audio.audio, mimeType: audio.mimeType, idioma: 'es-CO' });
    const norma = (t: string) => t.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '');
    expect(norma(texto.texto)).toContain('certificado de estratificacion');

    const sesion = await ai.voiceSession.issue({ userId: 'humo', proposito: 'practica', refId: 'caso-prac-01' });
    expect(sesion.token.length).toBeGreaterThan(20);
    expect(Date.parse(sesion.expiraEn)).toBeGreaterThan(Date.now());
  });
});
