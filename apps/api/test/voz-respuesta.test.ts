import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DiagnosticStartResponse,
  DiagnosticTurnResponse,
  LessonAnswerResponse,
  LessonOpenResponse,
  PracticeStartResponse,
  PracticeTurnResponse,
  VoiceSessionResponse,
  type TextToSpeech,
} from '@servigov/contracts';
import { ElevenLabsVoiceSessionIssuer, type FetchLike } from '@servigov/ai';
import { lessonId, SEED } from '@servigov/db';
import { createFakeAiServices } from '../src/services/ai';
import type { AppDeps } from '../src/deps';
import { AudioCache, AUDIO_TTL_MS } from '../src/services/audio-cache';
import { conVoz } from '../src/services/voz-respuesta';
import { login, makeApp, type TestApp } from './helpers';

/*
 * Respuestas habladas sin red: un TTS falso devuelve bytes fijos. Por voz, Sofía y el ciudadano
 * traen `audioUrl`; por chat nunca se sintetiza; si el TTS cae, el turno sigue sin audio.
 */

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
  vi.restoreAllMocks();
});

const MP3 = new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3, 4, 5]);

const fakeTts = (impl?: TextToSpeech['synthesize']) => {
  const synthesize = vi.fn<TextToSpeech['synthesize']>(impl ?? (async () => ({ audio: MP3, mimeType: 'audio/mpeg' })));
  return { synthesize } satisfies TextToSpeech;
};

async function setup(tts?: TextToSpeech) {
  t = await makeApp({ ai: createFakeAiServices({ tts, voces: { tutora: 'voz-sofia', ciudadano: 'voz-ciudadano' } }) });
  const laura = await login(t, SEED.emails.laura);
  const call = (method: 'POST' | 'GET', url: string, payload?: object, cookie = laura) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const startPractice = async (modo: 'voz' | 'chat' = 'voz') => {
    const s = await call('POST', '/api/practice/start', { caseId: SEED.cases.empatia, modo });
    expect(s.statusCode, s.body).toBe(201);
    return PracticeStartResponse.parse(s.json());
  };
  return { laura, call, startPractice };
}

describe('respuestas habladas', () => {
  it('práctica por voz: el ciudadano trae audioUrl con audio real y el content-type correcto; no se guarda en la transcripción', async () => {
    const tts = fakeTts();
    const { call, startPractice } = await setup(tts);
    const { attempt, caso } = await startPractice();
    const r = await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Buenos días, entiendo su molestia.', modo: 'voz' });
    expect(r.statusCode, r.body).toBe(200);
    const [own, answer] = PracticeTurnResponse.parse(r.json()).mensajes;
    expect(own!.audioUrl).toBeUndefined();
    expect(answer!.role).toBe('ciudadano');
    expect(answer!.audioUrl).toMatch(/^\/api\/voice\/audio\/[A-Za-z0-9_-]{20,}$/);
    expect(tts.synthesize).toHaveBeenCalledWith({ texto: answer!.texto, vozId: caso.vozId ?? 'voz-ciudadano' });

    const a = await call('GET', answer!.audioUrl!);
    expect(a.statusCode).toBe(200);
    expect(a.headers['content-type']).toBe('audio/mpeg');
    expect(a.headers['cache-control']).toContain('no-store');
    expect(new Uint8Array(a.rawPayload)).toEqual(MP3);

    const guardado = await t.deps.repos.getAttemptRow(attempt.id);
    expect(guardado!.transcripcion.every((m) => m.audioUrl === undefined)).toBe(true);
  });

  it('con TTS por partes: el turno responde sin esperar el audio y el audio llega completo al pedirlo', async () => {
    let soltar!: () => void;
    const segunda = new Promise<void>((r) => (soltar = r));
    const synthesize = vi.fn<TextToSpeech['synthesize']>();
    const stream = vi.fn<NonNullable<TextToSpeech['stream']>>(async () => ({
      mimeType: 'audio/mpeg',
      partes: (async function* () {
        yield MP3.slice(0, 3);
        await segunda;
        yield MP3.slice(3);
      })(),
    }));
    const { call, startPractice } = await setup({ synthesize, stream });
    const { attempt } = await startPractice();
    const r = await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Buenos días, entiendo su molestia.', modo: 'voz' });
    expect(r.statusCode, r.body).toBe(200);
    const answer = PracticeTurnResponse.parse(r.json()).mensajes[1]!;
    expect(answer.audioUrl).toMatch(/^\/api\/voice\/audio\//);
    expect(synthesize).not.toHaveBeenCalled();

    const pedido = call('GET', answer.audioUrl!);
    soltar();
    const a = await pedido;
    expect(a.statusCode).toBe(200);
    expect(a.headers['content-type']).toBe('audio/mpeg');
    expect(new Uint8Array(a.rawPayload)).toEqual(MP3);
    // Ya completo, se puede volver a pedir (y con Range también).
    const b = await call('GET', answer.audioUrl!);
    expect(new Uint8Array(b.rawPayload)).toEqual(MP3);
  });

  it('con TTS por partes que falla: el audio da 502 y luego 404; el turno no se cae', async () => {
    const stream = vi.fn<NonNullable<TextToSpeech['stream']>>(async () => {
      throw Object.assign(new Error('caído'), { name: 'VoiceProviderError', status: 500 });
    });
    const { call, startPractice } = await setup({ synthesize: vi.fn(), stream });
    const { attempt } = await startPractice();
    const r = await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Le explico el trámite.', modo: 'voz' });
    expect(r.statusCode, r.body).toBe(200);
    const answer = PracticeTurnResponse.parse(r.json()).mensajes[1]!;
    const a = await call('GET', answer.audioUrl!);
    expect([404, 502]).toContain(a.statusCode);
    const b = await call('GET', answer.audioUrl!);
    expect(b.statusCode).toBe(404);
  });

  it('por chat nunca sintetiza', async () => {
    const tts = fakeTts();
    const { call, startPractice } = await setup(tts);
    const { attempt, mensajes } = await startPractice('chat');
    expect(mensajes.every((m) => m.audioUrl === undefined)).toBe(true);
    const r = await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Buenos días.', modo: 'chat' });
    const sinModo = await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Le explico el paso a paso.' });
    for (const res of [r, sinModo]) {
      expect(res.statusCode).toBe(200);
      expect(PracticeTurnResponse.parse(res.json()).mensajes.every((m) => m.audioUrl === undefined)).toBe(true);
    }
    expect(tts.synthesize).not.toHaveBeenCalled();
  });

  it('TTS caído: el turno sigue sin audio y el registro no lleva el texto ni datos sensibles', async () => {
    const tts = fakeTts(async () => {
      throw Object.assign(new Error('ElevenLabs respondió 500 en tts'), { name: 'VoiceProviderError', status: 500 });
    });
    const { call, startPractice } = await setup(tts);
    const { attempt } = await startPractice();
    tts.synthesize.mockClear();
    const texto = 'Mi cédula es 1020304050, entiendo su molestia.';
    const r = await call('POST', `/api/practice/${attempt.id}/turn`, { texto, modo: 'voz' });
    expect(r.statusCode, r.body).toBe(200);
    const res = PracticeTurnResponse.parse(r.json());
    expect(res.mensajes.map((m) => m.role)).toEqual(['servidor', 'ciudadano']);
    expect(res.mensajes.every((m) => m.audioUrl === undefined)).toBe(true);
    expect(res.mensajes[1]!.texto.length).toBeGreaterThan(0);
    expect(tts.synthesize).toHaveBeenCalledTimes(1);

    // El fallo se registra con nombre y estado, sin el texto de la conversación.
    const logs: unknown[] = [];
    const deps = { ai: { tts, voces: { tutora: 'voz-sofia', ciudadano: 'voz-ciudadano' } }, audios: new AudioCache() } as unknown as AppDeps;
    const msg = { id: 'm1', role: 'ciudadano' as const, isAi: true, texto: 'Su cédula 1020304050 quedó registrada.', creadoEn: '2026-12-12T15:00:00.000Z' };
    const out = await conVoz(deps, { warn: (o, m) => logs.push([o, m]) }, { userId: 'u', modo: 'voz', mensajes: [msg] });
    expect(out).toEqual([msg]);
    expect(logs).toHaveLength(1);
    expect(JSON.stringify(logs)).toContain('VoiceProviderError');
    expect(JSON.stringify(logs)).toContain('500');
    expect(JSON.stringify(logs)).not.toContain('1020304050');
  });

  it('el audio de otra persona da 403; sin sesión 401; vencido o inexistente 404', async () => {
    const { call, startPractice } = await setup(fakeTts());
    const { attempt } = await startPractice();
    const r = PracticeTurnResponse.parse((await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Buenos días.', modo: 'voz' })).json());
    const url = r.mensajes[1]!.audioUrl!;

    const andres = await login(t, SEED.emails.andres);
    const ajeno = await call('GET', url, undefined, andres);
    expect(ajeno.statusCode).toBe(403);
    expect(ajeno.headers['content-type']).toContain('application/json');
    expect(ajeno.rawPayload.includes(Buffer.from(MP3))).toBe(false);
    expect((await t.app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect((await call('GET', '/api/voice/audio/no-existe')).statusCode).toBe(404);

    t.clock.now = new Date(t.clock.now.getTime() + AUDIO_TTL_MS + 1);
    const vencido = await call('GET', url);
    expect(vencido.statusCode).toBe(404);
    expect(vencido.json().error.code).toBe('audio_no_encontrado');
  });

  it('diagnóstico por voz: cada ciudadano habla; clase por voz: Sofía habla con la voz de la tutora', async () => {
    const tts = fakeTts();
    const { call } = await setup(tts);
    const start = DiagnosticStartResponse.parse((await call('POST', '/api/diagnostic/start', { modo: 'voz' })).json());
    const d = DiagnosticTurnResponse.parse((await call('POST', `/api/diagnostic/${start.diagnosticoId}/turn`, { texto: 'Entiendo su molestia.', modo: 'voz' })).json());
    for (const m of d.mensajes) expect(Boolean(m.audioUrl)).toBe(m.role === 'ciudadano');

    tts.synthesize.mockClear();
    const clase = lessonId(1, 2);
    const l = await call('POST', `/api/lessons/${clase}/answer`, { respuesta: 'Saludo y escucho.', modo: 'voz' });
    expect(l.statusCode, l.body).toBe(200);
    const sofia = LessonAnswerResponse.parse(l.json()).mensajes.filter((m) => m.role === 'sofia');
    expect(sofia.length).toBeGreaterThan(0);
    expect(sofia.every((m) => m.audioUrl)).toBe(true);
    expect(tts.synthesize.mock.calls.every(([i]) => i.vozId === 'voz-sofia')).toBe(true);
  });

  it('aperturas por voz: el ciudadano al contestar, Sofía y el primer caso del diagnóstico, Sofía al empezar la clase', async () => {
    const tts = fakeTts();
    const { call, startPractice } = await setup(tts);
    const p = await startPractice();
    expect(p.mensajes).toHaveLength(1);
    expect(p.mensajes[0]!.audioUrl).toMatch(/^\/api\/voice\/audio\//);
    expect(tts.synthesize).toHaveBeenCalledWith({ texto: p.mensajes[0]!.texto, vozId: p.caso.vozId ?? 'voz-ciudadano' });
    expect((await call('GET', p.mensajes[0]!.audioUrl!)).statusCode).toBe(200);
    // La transcripción guardada no lleva audio.
    expect((await t.deps.repos.getAttemptRow(p.attempt.id))!.transcripcion.every((m) => m.audioUrl === undefined)).toBe(true);

    tts.synthesize.mockClear();
    const d = DiagnosticStartResponse.parse((await call('POST', '/api/diagnostic/start', { modo: 'voz' })).json());
    for (const m of d.mensajes) expect(Boolean(m.audioUrl)).toBe(m.isAi);
    expect(d.mensajes.filter((m) => m.audioUrl).map((m) => m.role)).toEqual(['sofia', 'ciudadano']);
    expect(tts.synthesize.mock.calls.map(([i]) => i.vozId)[0]).toBe('voz-sofia');

    tts.synthesize.mockClear();
    const clase = lessonId(1, 2);
    const o = await call('POST', `/api/lessons/${clase}/open`, { modo: 'voz' });
    expect(o.statusCode, o.body).toBe(200);
    const abre = LessonOpenResponse.parse(o.json()).mensajes;
    expect(abre.length).toBeGreaterThan(0);
    expect(abre.every((m) => m.role === 'sofia' && m.audioUrl)).toBe(true);
    expect(tts.synthesize.mock.calls.every(([i]) => i.vozId === 'voz-sofia')).toBe(true);
    // Abrir no guarda avance.
    const userId = (await t.deps.repos.getAttemptRow(p.attempt.id))!.userId;
    expect(await t.deps.repos.getLessonProgress(userId, clase)).toBeFalsy();
  });

  it('aperturas por chat: sin audio y sin sintetizar; abrir algo que no es clase da 400', async () => {
    const tts = fakeTts();
    const { call, startPractice } = await setup(tts);
    const p = await startPractice('chat');
    const d = DiagnosticStartResponse.parse((await call('POST', '/api/diagnostic/start', { modo: 'chat' })).json());
    const o = LessonOpenResponse.parse((await call('POST', `/api/lessons/${lessonId(1, 2)}/open`, { modo: 'chat' })).json());
    for (const m of [...p.mensajes, ...d.mensajes, ...o.mensajes]) expect(m.audioUrl).toBeUndefined();
    expect(o.mensajes.length).toBeGreaterThan(0);
    expect(tts.synthesize).not.toHaveBeenCalled();
    expect((await call('POST', `/api/lessons/${lessonId(1, 1)}/open`, { modo: 'voz' })).statusCode).toBe(400);
  });

  it('sin TTS (voz simulada) los turnos por voz salen sin audio', async () => {
    const { call, startPractice } = await setup(undefined);
    const { attempt } = await startPractice();
    const r = PracticeTurnResponse.parse((await call('POST', `/api/practice/${attempt.id}/turn`, { texto: 'Hola.', modo: 'voz' })).json());
    expect(r.mensajes.every((m) => m.audioUrl === undefined)).toBe(true);
  });
});

describe('caché de audios', () => {
  it('tope de cantidad y de bytes: descarta los más antiguos; rechaza audios vacíos o enormes', () => {
    const c = new AudioCache({ maxItems: 2, maxBytes: 10, maxItemBytes: 6 });
    const a = c.put('u', new Uint8Array(4), 'audio/mpeg')!;
    const b = c.put('u', new Uint8Array(4), 'audio/mpeg')!;
    const d = c.put('u', new Uint8Array(4), 'audio/mpeg')!;
    expect(c.get(a, 'u').estado).toBe('no_encontrado');
    expect(c.get(b, 'u').estado).toBe('ok');
    expect(c.get(d, 'u').estado).toBe('ok');
    expect(c.totalBytes).toBeLessThanOrEqual(10);
    expect(c.put('u', new Uint8Array(0), 'audio/mpeg')).toBeNull();
    expect(c.put('u', new Uint8Array(7), 'audio/mpeg')).toBeNull();
    expect(a).not.toBe(b);
  });
});

describe('GET /voice/session', () => {
  it('entrega una credencial NUEVA en cada llamada (el token es de un solo uso) y sin caché', async () => {
    let n = 0;
    const fetch = vi.fn<FetchLike>(async () => new Response(JSON.stringify({ token: `sutkn_${++n}` }), { status: 200 }));
    const issuer = new ElevenLabsVoiceSessionIssuer({ apiKey: 'xi-prueba', modeloStt: 'scribe_v2', modeloTts: 'm', vozTutora: null, vozCiudadano: null, fetch });
    t = await makeApp({ ai: createFakeAiServices({ voiceSession: issuer }) });
    const laura = await login(t, SEED.emails.laura);
    const get = () => t.app.inject({ method: 'GET', url: '/api/voice/session?proposito=practica', headers: { cookie: laura } });
    const [r1, r2] = [await get(), await get()];
    const [v1, v2] = [VoiceSessionResponse.parse(r1.json()), VoiceSessionResponse.parse(r2.json())];
    expect(v1.token).not.toBe(v2.token);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(r1.headers['cache-control']).toBe('no-store');
    expect(r1.body).not.toContain('xi-prueba');
  });
});
