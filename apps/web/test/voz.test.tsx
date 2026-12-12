import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient, VoiceSessionResponse } from '@servigov/contracts';
import { api } from '../src/api';
import { resetMockData } from '../src/api/mock';
import { routes } from '../src/routes';
import { crearRemuestreo, crearVozReal, pcmBase64, scribeUrl, type AbrirCaptura, type SocketLike, type VozRealDeps } from '../src/voz/real';
import { VozNoDisponible, VozProvider, type CrearVoz, type VozOpciones } from '../src/voz';

/*
 * Voz real sin red: WebSocket, micrófono y captura simulados. Se comprueba el protocolo de
 * Scribe Realtime (token en la URL, `input_audio_chunk`, `commit`) y la conducta de la pantalla.
 */

class FakeSocket implements SocketLike {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  closed = false;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.onopen?.({});
    });
  }
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  emit(msg: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  static last() {
    return FakeSocket.all.at(-1)!;
  }
}

const credencial = (over: Partial<VoiceSessionResponse> = {}): VoiceSessionResponse => ({
  proveedor: 'elevenlabs',
  token: 'tok-un-solo-uso',
  expiraEn: new Date(Date.now() + 15 * 60_000).toISOString(),
  vozId: null,
  ...over,
});

let pcmSink: ((pcm: Int16Array) => void) | null = null;
let stops = 0;
const deps = (over: Partial<VozRealDeps> = {}): VozRealDeps => ({
  WebSocket: FakeSocket,
  getUserMedia: async () => ({ getTracks: () => [{ stop: () => (stops += 1) }] }) as unknown as MediaStream,
  abrirCaptura: (async (_s, alPcm) => {
    pcmSink = alPcm;
    return { detener: () => (pcmSink = null) };
  }) as AbrirCaptura,
  esperaMs: 500,
  ...over,
});
const fakeApi = (fn: ApiClient['voiceSession'] = async () => credencial()) => ({ voiceSession: vi.fn(fn) });

/** Espera a que exista el socket y lo inicia como lo haría ElevenLabs. */
const iniciar = async () => {
  await waitFor(() => expect(FakeSocket.all.length).toBeGreaterThan(0));
  const ws = FakeSocket.last();
  await waitFor(() => expect(ws.onmessage).not.toBeNull());
  ws.emit({ message_type: 'session_started', session_id: 's1', config: {} });
  return ws;
};

beforeEach(() => {
  FakeSocket.all = [];
  pcmSink = null;
  stops = 0;
  sessionStorage.clear();
  localStorage.clear();
  resetMockData();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('voz real · protocolo de Scribe Realtime', () => {
  it('URL con token de un solo uso, PCM 16 kHz en español y confirmación manual', () => {
    const u = new URL(scribeUrl('abc'));
    expect(`${u.origin}${u.pathname}`).toBe('wss://api.elevenlabs.io/v1/speech-to-text/realtime');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      token: 'abc',
      model_id: 'scribe_v2_realtime',
      audio_format: 'pcm_16000',
      language_code: 'es',
      commit_strategy: 'manual',
    });
  });

  it('PCM 16 bits little-endian en base64 y remuestreo a 16 kHz', () => {
    expect(pcmBase64(Int16Array.from([1, -2]))).toBe(btoa(String.fromCharCode(1, 0, 0xfe, 0xff)));
    const r = crearRemuestreo(48000);
    expect(r(new Float32Array(4800).fill(0.5)).length).toBe(1600);
    expect(r(new Float32Array(3).fill(1))[0]).toBe(0x7fff);
  });

  it('parciales → final: manda trozos, confirma al soltar y devuelve el texto confirmado', async () => {
    const parciales: string[] = [];
    const a = fakeApi();
    const voz = crearVozReal(a, { proposito: 'practica', refId: 'c1', onParcial: (t) => parciales.push(t) }, deps());
    const listo = voz.escuchar();
    const ws = await iniciar();
    await listo;
    expect(a.voiceSession).toHaveBeenCalledWith({ proposito: 'practica', refId: 'c1' });
    expect(ws.url).toContain('token=tok-un-solo-uso');

    pcmSink!(new Int16Array(4000).fill(7));
    expect(ws.sent).toHaveLength(1);
    expect(ws.sent[0]).toMatchObject({ message_type: 'input_audio_chunk', commit: false, sample_rate: 16000 });
    expect(typeof ws.sent[0]!.audio_base_64).toBe('string');

    ws.emit({ message_type: 'partial_transcript', text: 'Buenos días' });
    ws.emit({ message_type: 'partial_transcript', text: 'Buenos días, lamento' });
    expect(parciales.at(-1)).toBe('Buenos días, lamento');

    pcmSink!(new Int16Array(800));
    const fin = voz.terminar();
    expect(ws.sent.at(-1)).toMatchObject({ message_type: 'input_audio_chunk', commit: true, sample_rate: 16000 });
    ws.emit({ message_type: 'committed_transcript', text: 'Buenos días, lamento lo que pasó.' });
    await expect(fin).resolves.toEqual({ texto: 'Buenos días, lamento lo que pasó.' });
    expect(ws.closed).toBe(true);
    expect(stops).toBe(1);
  });

  it('pide una credencial nueva por turno (el token se consume al conectar)', async () => {
    const a = fakeApi();
    const voz = crearVozReal(a, { proposito: 'clase' }, deps());
    for (const texto of ['uno', 'dos']) {
      const listo = voz.escuchar();
      const ws = await iniciar();
      await listo;
      const fin = voz.terminar();
      ws.emit({ message_type: 'committed_transcript', text: texto });
      await expect(fin).resolves.toEqual({ texto });
    }
    expect(a.voiceSession).toHaveBeenCalledTimes(2);
    expect(FakeSocket.all).toHaveLength(2);
  });

  it('auth_error al conectar → sin_credencial; sin credencial de la API → sin_credencial', async () => {
    const voz = crearVozReal(fakeApi(), { proposito: 'practica' }, deps());
    const listo = voz.escuchar();
    await waitFor(() => expect(FakeSocket.all.length).toBe(1));
    await waitFor(() => expect(FakeSocket.last().onmessage).not.toBeNull());
    FakeSocket.last().emit({ message_type: 'auth_error', error: 'token inválido' });
    await expect(listo).rejects.toMatchObject({ motivo: 'sin_credencial' });
    expect(stops).toBe(1);

    const sinApi = crearVozReal(
      fakeApi(async () => {
        throw new Error('503');
      }),
      { proposito: 'practica' },
      deps(),
    );
    await expect(sinApi.escuchar()).rejects.toBeInstanceOf(VozNoDisponible);
    await expect(sinApi.escuchar()).rejects.toMatchObject({ motivo: 'sin_credencial' });
  });

  it('un error a mitad avisa enseguida con onFallo; sin texto final → sin_transcripcion', async () => {
    const fallos: string[] = [];
    const voz = crearVozReal(fakeApi(), { proposito: 'practica', onFallo: (m) => fallos.push(m) }, deps());
    const listo = voz.escuchar();
    const ws = await iniciar();
    await listo;
    ws.emit({ message_type: 'quota_exceeded', error: 'sin cupo' });
    expect(fallos).toEqual(['error']);
    await expect(voz.terminar()).rejects.toMatchObject({ motivo: 'error' });

    const muda = crearVozReal(fakeApi(), { proposito: 'practica' }, deps({ esperaMs: 30 }));
    const l2 = muda.escuchar();
    await iniciar();
    await l2;
    await expect(muda.terminar()).rejects.toMatchObject({ motivo: 'sin_transcripcion' });
  });

  it('permiso negado → permiso_negado, sin pedir credencial', async () => {
    const a = fakeApi();
    const voz = crearVozReal(
      a,
      { proposito: 'practica' },
      deps({
        getUserMedia: async () => {
          throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
        },
      }),
    );
    await expect(voz.escuchar()).rejects.toMatchObject({ motivo: 'permiso_negado' });
    expect(a.voiceSession).not.toHaveBeenCalled();
  });
});

describe('voz real en la pantalla M18', () => {
  const renderVoz = (opts: { api?: ReturnType<typeof fakeApi> } = {}) => {
    const a = opts.api ?? fakeApi();
    const crear: CrearVoz = (o: VozOpciones) => crearVozReal(a, o, deps());
    const router = createMemoryRouter(routes, { initialEntries: ['/app/practica/l-8?modo=voz'] });
    render(
      <VozProvider crear={crear}>
        <RouterProvider router={router} />
      </VozProvider>,
    );
  };

  it('parciales en la transcripción en vivo y, con el final, el turno normal (practiceTurn)', async () => {
    const turn = vi.spyOn(api, 'practiceTurn');
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    await user.click(await screen.findByRole('button', { name: 'Hablar' }));
    const ws = await iniciar();
    await screen.findByRole('button', { name: 'Enviar lo que dije' });
    ws.emit({ message_type: 'partial_transcript', text: 'Lamento mucho' });
    const log = screen.getByRole('log', { name: 'Transcripción en vivo' });
    expect(await within(log).findByText('Lamento mucho')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Enviar lo que dije' }));
    expect(ws.sent.at(-1)).toMatchObject({ commit: true });
    ws.emit({ message_type: 'committed_transcript', text: 'Lamento mucho que le haya pasado dos veces.' });
    await waitFor(() => expect(turn).toHaveBeenCalledWith(expect.any(String), { texto: 'Lamento mucho que le haya pasado dos veces.', modo: 'voz' }));
    expect(await within(log).findByText('Lamento mucho que le haya pasado dos veces.')).toBeTruthy();
  });

  it('si el WebSocket falla mientras habla, pasa a chat con aviso', async () => {
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    await user.click(await screen.findByRole('button', { name: 'Hablar' }));
    const ws = await iniciar();
    await screen.findByRole('button', { name: 'Enviar lo que dije' });
    ws.onclose?.({});
    expect(await screen.findByText(/La voz falló/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toBeTruthy();
  });

  it('si la API no entrega la credencial, pasa a chat con aviso', async () => {
    const user = userEvent.setup({ delay: null });
    renderVoz({
      api: fakeApi(async () => {
        throw new Error('503');
      }),
    });
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    await user.click(await screen.findByRole('button', { name: 'Hablar' }));
    expect(await screen.findByText(/La voz no está disponible ahora/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toBeTruthy();
  });
});
