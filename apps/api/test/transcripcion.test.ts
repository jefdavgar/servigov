import { afterEach, describe, expect, it } from 'vitest';
import { SEED } from '@servigov/db';
import { contextoDe, crearTranscriptor, GeminiTranscriptor, instruccion, wavDePcm, type Transcriptor } from '../src/services/transcripcion';
import { login, makeApp, type TestApp } from './helpers';

const respuesta = (texto: string, status = 200) =>
  (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }), { status })) as unknown as typeof fetch;

describe('segunda pasada con Gemini (Vertex AI)', () => {
  it('WAV de 16 kHz y una instrucción que no inventa y lleva el contexto', () => {
    const w = wavDePcm(new Uint8Array(3200));
    expect(new TextDecoder().decode(w.slice(0, 4))).toBe('RIFF');
    expect(w.byteLength).toBe(3244);
    const i = instruccion('Caso «Recibo del predial».');
    expect(i).toContain('Caso «Recibo del predial».');
    expect(i).toContain('[SIN_VOZ]');
    expect(contextoDe('caso-prac-01', 'Vengo por lo del recibo')).toMatch(/Caso «.+»\. La otra persona acaba de decir: «Vengo por lo del recibo»/);
  });

  it('devuelve el texto; [SIN_VOZ], error o respuesta vacía dan null', async () => {
    const pcm = new Uint8Array(32000);
    const llamadas: string[] = [];
    const f = (async (url: string) => {
      llamadas.push(url);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ' Buenos días, señora. ' }] } }] }));
    }) as unknown as typeof fetch;
    const g = new GeminiTranscriptor({ proyecto: 'p1', token: 't', fetch: f });
    expect(await g.transcribir({ pcm, contexto: '' })).toBe('Buenos días, señora.');
    expect(llamadas[0]).toBe('https://aiplatform.googleapis.com/v1/projects/p1/locations/global/publishers/google/models/gemini-3.5-flash-lite:generateContent');
    expect(await new GeminiTranscriptor({ proyecto: 'p', token: 't', fetch: respuesta('[SIN_VOZ]') }).transcribir({ pcm, contexto: '' })).toBeNull();
    expect(await new GeminiTranscriptor({ proyecto: 'p', token: 't', fetch: respuesta('x', 500) }).transcribir({ pcm, contexto: '' })).toBeNull();
    expect(await new GeminiTranscriptor({ proyecto: 'p', token: 't', fetch: respuesta('  ') }).transcribir({ pcm, contexto: '' })).toBeNull();
  });

  it('solo se enciende con VOZ_REFINAR=gemini y VERTEX_PROJECT', () => {
    expect(crearTranscriptor({})).toBeUndefined();
    expect(crearTranscriptor({ VOZ_REFINAR: 'gemini' })).toBeUndefined();
    expect(crearTranscriptor({ VOZ_REFINAR: 'gemini', VERTEX_PROJECT: 'p' })).toBeInstanceOf(GeminiTranscriptor);
  });
});

describe('POST /api/voice/transcribe', () => {
  let t: TestApp;
  afterEach(async () => t?.close());
  const audio = (bytes: number) => Buffer.alloc(bytes).toString('base64');

  it('con transcriptor devuelve su texto con el contexto del caso; sin él, null', async () => {
    const vistos: string[] = [];
    const transcriptor: Transcriptor = { transcribir: async ({ contexto }) => (vistos.push(contexto), 'Buenos días, señora.') };
    t = await makeApp({ transcriptor });
    const cookie = await login(t, SEED.emails.laura);
    const r = await t.app.inject({ method: 'POST', url: '/api/voice/transcribe', headers: { cookie }, payload: { proposito: 'practica', refId: 'caso-prac-01', audioBase64: audio(32000), ultimo: 'Vengo por el recibo' } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ texto: 'Buenos días, señora.' });
    expect(vistos[0]).toContain('Vengo por el recibo');
    // Audio de menos de 0,1 s: no se manda.
    const corto = await t.app.inject({ method: 'POST', url: '/api/voice/transcribe', headers: { cookie }, payload: { proposito: 'practica', audioBase64: audio(100) } });
    expect(corto.json()).toEqual({ texto: null });
  });

  it('sin transcriptor responde null y exige sesión', async () => {
    t = await makeApp();
    const sin = await t.app.inject({ method: 'POST', url: '/api/voice/transcribe', payload: { proposito: 'practica', audioBase64: audio(32000) } });
    expect(sin.statusCode).toBe(401);
    const cookie = await login(t, SEED.emails.laura);
    const r = await t.app.inject({ method: 'POST', url: '/api/voice/transcribe', headers: { cookie }, payload: { proposito: 'practica', audioBase64: audio(32000) } });
    expect(r.json()).toEqual({ texto: null });
  });
});
