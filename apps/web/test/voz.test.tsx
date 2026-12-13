import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient, VoiceSessionResponse } from '@servigov/contracts';
import { api } from '../src/api';
import { resetMockData } from '../src/api/mock';
import { routes } from '../src/routes';
import { crearRemuestreo, crearVozReal, pcmBase64, scribeUrl, type AbrirCaptura, type SocketLike, type VozRealDeps } from '../src/voz/real';
import { crearVozSimulada, Reproductor, ReproductorProvider, VozNoDisponible, VozProvider, type AudioLike, type CrearAudio, type CrearVoz, type VozOpciones } from '../src/voz';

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
  silencioFinMs: 10,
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

  it('sin botones: confirmación por silencio (VAD) de 1 s', () => {
    const q = new URL(scribeUrl('abc', { vad: true })).searchParams;
    expect(q.get('commit_strategy')).toBe('vad');
    expect(q.get('vad_silence_threshold_secs')).toBe('1.0');
  });

  it('guarda lo que se dice mientras abre la conexión y lo manda al abrir', async () => {
    const voz = crearVozReal(fakeApi(), { proposito: 'practica' }, deps());
    const listo = voz.escuchar();
    await waitFor(() => expect(pcmSink).not.toBeNull());
    pcmSink!(new Int16Array(6000).fill(3));
    const ws = await iniciar();
    await listo;
    expect(ws.sent.length).toBe(2);
    expect(ws.sent.every((m) => m.commit === false)).toBe(true);
  });

  it('sin botones: el texto confirmado por silencio llega por onTurnoSolo y mide el nivel', async () => {
    const turnos: string[] = [];
    const niveles: number[] = [];
    const voz = crearVozReal(fakeApi(), { proposito: 'practica', manosLibres: true, onTurnoSolo: (t) => turnos.push(t), onNivel: (n) => niveles.push(n) }, deps());
    const listo = voz.escuchar();
    const ws = await iniciar();
    await listo;
    pcmSink!(new Int16Array(1600).fill(8000));
    expect(niveles.at(-1)).toBeGreaterThan(0.5);
    ws.emit({ message_type: 'committed_transcript', text: 'Lamento la espera.' });
    await waitFor(() => expect(turnos).toEqual(['Lamento la espera.']));
    expect(ws.closed).toBe(true);
  });

  it('segunda pasada: el texto afinado reemplaza al de en vivo, con el audio del turno y lo último que dijo el personaje', async () => {
    const turnos: string[] = [];
    const procesando: number[] = [];
    const a = { voiceSession: vi.fn(async () => credencial()), voiceTranscribe: vi.fn(async () => ({ texto: 'Buenos días, señora Rosa.' })) };
    const voz = crearVozReal(a, { proposito: 'practica', refId: 'c1', manosLibres: true, ultimo: () => 'Vengo por el recibo', onTurnoSolo: (t) => turnos.push(t), onProcesando: () => procesando.push(1) }, deps());
    const listo = voz.escuchar();
    const ws = await iniciar();
    await listo;
    pcmSink!(new Int16Array(16000).fill(500));
    ws.emit({ message_type: 'committed_transcript', text: 'Buenos días señora rosa' });
    await waitFor(() => expect(turnos).toEqual(['Buenos días, señora Rosa.']));
    expect(procesando).toHaveLength(1);
    expect(a.voiceTranscribe).toHaveBeenCalledWith(expect.objectContaining({ proposito: 'practica', refId: 'c1', ultimo: 'Vengo por el recibo' }));
    const enviado = (a.voiceTranscribe.mock.calls as unknown as [{ audioBase64: string }][])[0]![0];
    expect(atob(enviado.audioBase64).length).toBe(32000);
  });

  it('una pausa no corta la frase: si sigue hablando, los dos trozos van en un solo turno', async () => {
    const turnos: string[] = [];
    const voz = crearVozReal({ voiceSession: vi.fn(async () => credencial()) }, { proposito: 'practica', manosLibres: true, onTurnoSolo: (t) => turnos.push(t) }, deps({ silencioFinMs: 60 }));
    const listo = voz.escuchar();
    const ws = await iniciar();
    await listo;
    ws.emit({ message_type: 'committed_transcript', text: 'Sí, claro.' });
    ws.emit({ message_type: 'partial_transcript', text: 'Le cuento' });
    ws.emit({ message_type: 'committed_transcript', text: 'Le cuento que el recibo sale a las doce.' });
    await waitFor(() => expect(turnos).toEqual(['Sí, claro. Le cuento que el recibo sale a las doce.']));
  });

  it('mientras el micrófono oye voz no cierra el turno aunque Scribe ya haya confirmado', async () => {
    let reloj = 0;
    const turnos: string[] = [];
    const voz = crearVozReal({ voiceSession: vi.fn(async () => credencial()) }, { proposito: 'practica', manosLibres: true, onTurnoSolo: (t) => turnos.push(t) }, deps({ silencioFinMs: 1500, ahora: () => reloj }));
    const listo = voz.escuchar();
    const ws = await iniciar();
    await listo;
    pcmSink!(new Int16Array(1600).fill(30)); // ruido de fondo
    pcmSink!(new Int16Array(1600).fill(3000)); // voz
    reloj = 1000;
    ws.emit({ message_type: 'committed_transcript', text: 'Sí, claro.' });
    reloj = 1200;
    pcmSink!(new Int16Array(1600).fill(3000)); // vuelve a hablar antes de 1,5 s
    reloj = 2600;
    await new Promise((r) => setTimeout(r, 400));
    expect(turnos).toEqual([]);
    reloj = 2800;
    ws.emit({ message_type: 'committed_transcript', text: 'Le cuento que el recibo sale hoy.' });
    reloj = 4400;
    await waitFor(() => expect(turnos).toEqual(['Sí, claro. Le cuento que el recibo sale hoy.']));
  });

  it('segunda pasada sin texto o con error: se queda el texto en vivo', async () => {
    for (const voiceTranscribe of [vi.fn(async () => ({ texto: null })), vi.fn(async () => Promise.reject(new Error('503')))]) {
      FakeSocket.all = [];
      const turnos: string[] = [];
      const voz = crearVozReal({ voiceSession: vi.fn(async () => credencial()), voiceTranscribe }, { proposito: 'practica', manosLibres: true, onTurnoSolo: (t) => turnos.push(t) }, deps());
      const listo = voz.escuchar();
      const ws = await iniciar();
      await listo;
      pcmSink!(new Int16Array(16000).fill(500));
      ws.emit({ message_type: 'committed_transcript', text: 'Buenos días.' });
      await waitFor(() => expect(turnos).toEqual(['Buenos días.']));
    }
  });

  it('cancelar mientras abre la conexión descarta la escucha sin fallar', async () => {
    const fallos: string[] = [];
    const voz = crearVozReal(fakeApi(), { proposito: 'practica', onFallo: (m) => fallos.push(m) }, deps());
    const listo = voz.escuchar();
    await waitFor(() => expect(FakeSocket.all.length).toBe(1));
    voz.cancelar();
    await expect(listo).rejects.toMatchObject({ message: 'cancelado' });
    expect(fallos).toEqual([]);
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
    // Llamada sin botones: el micrófono se abre solo al contestar.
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

  it('sin botones: cuando ElevenLabs confirma por silencio, el turno se envía solo y el micrófono vuelve a abrirse', async () => {
    const turn = vi.spyOn(api, 'practiceTurn');
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    const ws = await iniciar();
    expect(new URL(ws.url).searchParams.get('commit_strategy')).toBe('vad');
    expect(await screen.findByText('Te escucho')).toBeTruthy();
    ws.emit({ message_type: 'partial_transcript', text: 'Buenos días' });
    ws.emit({ message_type: 'committed_transcript', text: 'Buenos días, señora.' });
    await waitFor(() => expect(turn).toHaveBeenCalledWith(expect.any(String), { texto: 'Buenos días, señora.', modo: 'voz' }));
    expect(ws.closed).toBe(true);
    // Tras la respuesta, se abre una conexión nueva sin tocar nada.
    await waitFor(() => expect(FakeSocket.all.length).toBe(2));
  });

  it('silenciar mi micrófono suelta la conexión y no vuelve a escuchar hasta activarlo', async () => {
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    const ws = await iniciar();
    await screen.findByText('Te escucho');
    const mic = screen.getByRole('button', { name: 'Silenciar mi micrófono' });
    await user.click(mic);
    expect(mic.getAttribute('aria-pressed')).toBe('true');
    expect(ws.closed).toBe(true);
    expect(await screen.findByText('Micrófono en silencio')).toBeTruthy();
    await new Promise((res) => setTimeout(res, 500));
    expect(FakeSocket.all).toHaveLength(1);
    await user.click(mic);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
  });

  it('silenciar a mitad de frase guarda lo dicho y lo suma a lo que diga al reactivar', async () => {
    const turn = vi.spyOn(api, 'practiceTurn');
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    const ws = await iniciar();
    await screen.findByText('Te escucho');
    ws.emit({ message_type: 'partial_transcript', text: 'Buenos días, le cuento que' });
    const mic = screen.getByRole('button', { name: 'Silenciar mi micrófono' });
    await user.click(mic);
    expect(ws.sent.at(-1)).toMatchObject({ commit: true });
    ws.emit({ message_type: 'committed_transcript', text: 'Buenos días, le cuento que' });
    const log = screen.getByRole('log', { name: 'Transcripción en vivo' });
    expect(await within(log).findByText('Buenos días, le cuento que')).toBeTruthy();
    expect(within(log).getByText('Tú · en pausa')).toBeTruthy();
    expect(turn).not.toHaveBeenCalled();

    await user.click(mic);
    await waitFor(() => expect(FakeSocket.all).toHaveLength(2));
    const ws2 = FakeSocket.last();
    await waitFor(() => expect(ws2.readyState).toBe(1));
    ws2.emit({ message_type: 'session_started' });
    ws2.emit({ message_type: 'partial_transcript', text: 'el recibo' });
    expect(await within(log).findByText('Buenos días, le cuento que el recibo')).toBeTruthy();
    ws2.emit({ message_type: 'committed_transcript', text: 'el recibo llega el lunes.' });
    await waitFor(() => expect(turn).toHaveBeenCalledWith(expect.any(String), { texto: 'Buenos días, le cuento que el recibo llega el lunes.', modo: 'voz' }));
    expect(turn).toHaveBeenCalledTimes(1);
  });

  it('con el micrófono en silencio, el botón grande envía lo que ya había dicho', async () => {
    const turn = vi.spyOn(api, 'practiceTurn');
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    const ws = await iniciar();
    await screen.findByText('Te escucho');
    ws.emit({ message_type: 'partial_transcript', text: 'Ya le reprogramo la cita' });
    await user.click(screen.getByRole('button', { name: 'Silenciar mi micrófono' }));
    ws.emit({ message_type: 'committed_transcript', text: 'Ya le reprogramo la cita.' });
    const enviar = await screen.findByRole('button', { name: 'Enviar lo que dije' });
    await waitFor(() => expect((enviar as HTMLButtonElement).disabled).toBe(false));
    await user.click(enviar);
    await waitFor(() => expect(turn).toHaveBeenCalledWith(expect.any(String), { texto: 'Ya le reprogramo la cita.', modo: 'voz' }));
  });

  it('si el WebSocket falla mientras habla, pasa a chat con aviso', async () => {
    const user = userEvent.setup({ delay: null });
    renderVoz();
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    // Llamada sin botones: el micrófono se abre solo al contestar.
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
    expect(await screen.findByText(/La voz no está disponible ahora/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toBeTruthy();
  });
});

/** Audio falso: registra lo que suena y deja terminar, fallar o bloquear a mano. */
class FakeAudio implements AudioLike {
  static all: FakeAudio[] = [];
  onended: ((ev: Event) => unknown) | null = null;
  onerror: ((ev: Event | string) => unknown) | null = null;
  paused = true;
  constructor(
    readonly url: string,
    private readonly bloqueado = false,
  ) {
    FakeAudio.all.push(this);
  }
  play() {
    if (this.bloqueado) return Promise.reject(new DOMException('autoplay', 'NotAllowedError'));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  terminar() {
    this.paused = true;
    this.onended?.(new Event('ended'));
  }
}

describe('respuesta hablada en M18', () => {
  const conAudio = () => {
    const original = api.practiceTurn.bind(api);
    return vi.spyOn(api, 'practiceTurn').mockImplementation(async (id, body) => {
      const res = await original(id, body);
      return { ...res, mensajes: res.mensajes.map((m, i) => (m.isAi ? { ...m, audioUrl: `/api/voice/audio/a${FakeAudio.all.length}-${i}` } : m)) };
    });
  };
  const renderLlamada = (crearAudio: CrearAudio) => {
    const router = createMemoryRouter(routes, { initialEntries: ['/app/practica/l-8?modo=voz'] });
    render(
      <ReproductorProvider crear={crearAudio}>
        <VozProvider crear={crearVozSimulada}>
          <RouterProvider router={router} />
        </VozProvider>
      </ReproductorProvider>,
    );
  };
  const hablar = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Hablar' }));
    await user.click(await screen.findByRole('button', { name: 'Enviar lo que dije' }));
  };

  beforeEach(() => {
    FakeAudio.all = [];
  });

  it('reproduce el audioUrl del ciudadano, dice «Hablando…» y bloquea el micrófono hasta que termina', async () => {
    conAudio();
    const user = userEvent.setup({ delay: null });
    renderLlamada((url) => new FakeAudio(url));
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    await hablar(user);

    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const audio = FakeAudio.all[0]!;
    expect(audio.url).toMatch(/^\/api\/voice\/audio\//);
    expect(audio.paused).toBe(false);
    expect(await screen.findByText(/está hablando/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Hablar' }) as HTMLButtonElement).disabled).toBe(true);
    // El texto se ve como subtítulo mientras suena.
    const log = screen.getByRole('log', { name: 'Transcripción en vivo' });
    expect(within(log).getAllByText(/./).length).toBeGreaterThan(2);

    audio.terminar();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Hablar' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(/está hablando/)).toBeNull();
  });

  it('silenciar corta el audio, suelta el micrófono y los turnos siguientes no suenan', async () => {
    conAudio();
    const user = userEvent.setup({ delay: null });
    renderLlamada((url) => new FakeAudio(url));
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    await hablar(user);
    await screen.findByText(/está hablando/);

    const mute = screen.getByRole('button', { name: 'Silenciar las respuestas' });
    await user.click(mute);
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    expect(FakeAudio.all[0]!.paused).toBe(true);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Hablar' }) as HTMLButtonElement).disabled).toBe(false));

    await hablar(user);
    await waitFor(() => expect(api.practiceTurn).toHaveBeenCalledTimes(2));
    expect(FakeAudio.all).toHaveLength(1);
    expect(localStorage.getItem('sg.silencio')).toBe('1');
  });

  it('si el navegador bloquea la reproducción, se ve el texto y el micrófono sigue disponible', async () => {
    const turn = conAudio();
    const user = userEvent.setup({ delay: null });
    renderLlamada((url) => new FakeAudio(url, true));
    await user.click(await screen.findByRole('button', { name: 'Contestar la llamada' }));
    await hablar(user);
    await waitFor(() => expect(FakeAudio.all).toHaveLength(1));
    const res = await turn.mock.results[0]!.value;
    const log = screen.getByRole('log', { name: 'Transcripción en vivo' });
    expect(await within(log).findByText(res.mensajes[1]!.texto)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Hablar' }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(/está hablando/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Reproductor', () => {
  it('toca en orden (diagnóstico: dos ciudadanos), salta un audio caído y avisa cuando termina', () => {
    const creados: FakeAudio[] = [];
    const estados: boolean[] = [];
    const r = new Reproductor((url) => {
      const a = new FakeAudio(url);
      creados.push(a);
      return a;
    }, (h) => estados.push(h));
    r.reproducir(['/a1', '/a2', '/a3']);
    expect(creados.map((a) => a.url)).toEqual(['/a1']);
    creados[0]!.terminar();
    expect(creados.map((a) => a.url)).toEqual(['/a1', '/a2']);
    creados[1]!.onerror?.('404');
    expect(creados.at(-1)!.url).toBe('/a3');
    creados[2]!.terminar();
    expect(estados.at(-1)).toBe(false);
    expect(estados.slice(0, 3)).toEqual([true, true, true]);
  });
});
