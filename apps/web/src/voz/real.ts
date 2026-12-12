import type { ApiClient, VoiceSessionResponse } from '@servigov/contracts';
import { crearVozSimulada } from './simulada';
import { VozNoDisponible, type VozCliente, type VozMotivo, type VozOpciones } from './types';

/*
 * Voz real: voz a texto en vivo con ElevenLabs Scribe Realtime (WebSocket), sin llaves en el
 * navegador. Protocolo según la documentación oficial (ver docs/decisiones.md):
 *   https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
 *   https://elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/transcripts-and-commit-strategies
 *   https://elevenlabs.io/docs/eleven-api/guides/how-to/speech-to-text/realtime/client-side-streaming
 *
 * Cada turno (pulsar para hablar):
 *  1. abre el micrófono (getUserMedia);
 *  2. pide a la API una credencial de un solo uso `realtime_scribe` (`GET /voice/session`);
 *     se consume al conectar, así que se pide una por turno;
 *  3. conecta `wss://…/v1/speech-to-text/realtime?token=…&model_id=…&audio_format=pcm_16000
 *     &language_code=es&commit_strategy=manual` y espera `session_started`;
 *  4. manda el audio como PCM 16 bits little-endian, mono, 16 kHz, en mensajes
 *     `{ message_type: 'input_audio_chunk', audio_base_64, commit: false, sample_rate: 16000 }`
 *     de ~250 ms (la guía pide trozos de 0,1 a 1 s);
 *  5. cada `partial_transcript` se entrega a la pantalla con `onParcial`;
 *  6. al soltar, manda el último trozo con `commit: true` y espera el `committed_transcript`:
 *     ese texto es el turno (la pantalla llama a `practiceTurn`/`diagnosticTurn`).
 * Cualquier mensaje de error del servidor, un cierre inesperado o la falta de respuesta hacen
 * caer la pantalla a chat (`VozNoDisponible`).
 *
 * Pendiente (no documentado): códigos de cierre del WebSocket y reconexión. No se usa
 * `previous_text` ni marcas de tiempo. El texto a voz no llega por este canal (Scribe solo
 * transcribe): si la API llena `audioUrl` en los mensajes, la pantalla podrá reproducirlo.
 */

export const SCRIBE_URL = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime';
export const SCRIBE_MODELO = 'scribe_v2_realtime';
export const SCRIBE_HZ = 16000;
/** ~250 ms de audio por mensaje. */
const MUESTRAS_POR_TROZO = SCRIBE_HZ / 4;

/** Mensajes de error del servidor (`message_type`); todos traen `error`. */
const ERRORES = new Set([
  'error',
  'auth_error',
  'quota_exceeded',
  'commit_throttled',
  'unaccepted_terms',
  'rate_limited',
  'queue_overflow',
  'resource_exhausted',
  'session_time_limit_exceeded',
  'input_error',
  'invalid_request',
  'chunk_size_exceeded',
  'insufficient_audio_activity',
  'transcriber_error',
]);

/** Lo mínimo del WebSocket del navegador que se usa (las pruebas pasan uno simulado). */
export interface SocketLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}
export type SocketCtor = new (url: string) => SocketLike;

/** Captura del micrófono ya convertida a PCM 16 bits a 16 kHz. */
export interface Captura {
  detener(): void;
}
export type AbrirCaptura = (stream: MediaStream, alPcm: (pcm: Int16Array) => void) => Promise<Captura>;

export interface VozRealDeps {
  WebSocket?: SocketCtor;
  getUserMedia?: (c: MediaStreamConstraints) => Promise<MediaStream>;
  abrirCaptura?: AbrirCaptura;
  url?: string;
  modelo?: string;
  /** Espera de `session_started` y del texto final tras soltar. */
  esperaMs?: number;
}

const OPEN = 1;

/** URL del WebSocket con la credencial de un solo uso (el navegador no puede mandar encabezados). */
export function scribeUrl(token: string, { url = SCRIBE_URL, modelo = SCRIBE_MODELO }: { url?: string; modelo?: string } = {}) {
  const q = new URLSearchParams({
    token,
    model_id: modelo,
    audio_format: `pcm_${SCRIBE_HZ}`,
    language_code: 'es',
    commit_strategy: 'manual',
  });
  return `${url}?${q.toString()}`;
}

/** PCM 16 bits little-endian → base64. */
export function pcmBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.length * 2);
  const view = new DataView(bytes.buffer);
  pcm.forEach((v, i) => view.setInt16(i * 2, v, true));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const motivoDe = (tipo: string): VozMotivo => (tipo === 'auth_error' ? 'sin_credencial' : 'error');

export function crearVozReal(api: Pick<ApiClient, 'voiceSession'>, opciones: VozOpciones, deps: VozRealDeps = {}): VozCliente {
  const Ws: SocketCtor | undefined = deps.WebSocket ?? (typeof WebSocket === 'undefined' ? undefined : (WebSocket as unknown as SocketCtor));
  const getUserMedia =
    deps.getUserMedia ??
    (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia ? (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c) : undefined);
  const abrirCaptura = deps.abrirCaptura ?? (typeof AudioContext === 'undefined' ? undefined : capturaPcm16k);
  const espera = deps.esperaMs ?? 8000;
  // Con credencial simulada (API sin llave de ElevenLabs) los turnos se simulan.
  const simulada = crearVozSimulada(opciones);

  let turno: Turno | null = null;
  let usandoSimulada = false;

  const fallar = (t: Turno, motivo: VozMotivo, msg: string) => {
    if (t.fallo) return;
    t.fallo = new VozNoDisponible(motivo, msg);
    t.alFallar(t.fallo);
    // Si la persona está hablando, la pantalla se entera ya (no al soltar).
    if (t.listo && !t.terminando) opciones.onFallo?.(motivo);
  };

  return {
    tipo: 'real',
    async escuchar() {
      if (!getUserMedia || !Ws || !abrirCaptura) throw new VozNoDisponible('sin_soporte', 'El navegador no permite usar el micrófono en vivo');
      soltar(turno);
      turno = null;
      usandoSimulada = false;

      let stream: MediaStream;
      try {
        stream = await getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        const name = (e as { name?: string }).name;
        throw new VozNoDisponible(name === 'NotAllowedError' || name === 'SecurityError' ? 'permiso_negado' : 'sin_soporte', 'No se pudo abrir el micrófono');
      }

      let credencial: VoiceSessionResponse;
      try {
        credencial = await api.voiceSession({ proposito: opciones.proposito, ...(opciones.refId ? { refId: opciones.refId } : {}) });
      } catch {
        stopStream(stream);
        throw new VozNoDisponible('sin_credencial', 'La API no entregó la credencial de voz');
      }
      if (credencial.simulada) {
        // Modo simulado de la API: el micrófono se pidió de verdad, el texto es de guion.
        stopStream(stream);
        usandoSimulada = true;
        await simulada.escuchar();
        return;
      }

      const t = nuevoTurno(stream);
      turno = t;
      try {
        t.ws = new Ws(scribeUrl(credencial.token, { ...(deps.url ? { url: deps.url } : {}), ...(deps.modelo ? { modelo: deps.modelo } : {}) }));
      } catch {
        soltar(t);
        throw new VozNoDisponible('error', 'No se pudo abrir la conexión de voz');
      }
      const ws = t.ws;
      const inicio = new Promise<void>((resolve, reject) => {
        t.alIniciar = resolve;
        t.alFallar = reject;
      });
      ws.onmessage = (ev) => recibir(t, ev.data);
      ws.onerror = () => fallar(t, 'error', 'Falló la conexión de voz');
      ws.onclose = () => {
        if (!t.cerrando) fallar(t, 'error', 'Se cerró la conexión de voz');
      };
      const reloj = setTimeout(() => fallar(t, 'error', 'La voz no respondió a tiempo'), espera);
      try {
        await inicio;
      } catch (e) {
        soltar(t);
        turno = null;
        throw e;
      } finally {
        clearTimeout(reloj);
      }
      t.listo = true;
      try {
        t.captura = await abrirCaptura(stream, (pcm) => empujar(t, pcm));
      } catch {
        soltar(t);
        turno = null;
        throw new VozNoDisponible('sin_soporte', 'No se pudo leer el audio del micrófono');
      }
    },

    async terminar() {
      if (usandoSimulada) {
        usandoSimulada = false;
        return simulada.terminar();
      }
      const t = turno;
      if (!t) throw new VozNoDisponible('error', 'No estaba escuchando');
      t.terminando = true;
      t.captura?.detener();
      t.captura = null;
      try {
        if (t.fallo) throw t.fallo;
        const final = new Promise<void>((resolve, reject) => {
          t.alFinal = resolve;
          t.alFallar = reject;
        });
        enviar(t, true);
        const reloj = setTimeout(() => {
          // Sin respuesta final: sirve lo último que se oyó, si hubo algo.
          if (t.parcial.trim()) {
            t.segmentos.push(t.parcial);
            t.alFinal?.();
          } else fallar(t, 'sin_transcripcion', 'No llegó la transcripción');
        }, espera);
        try {
          await final;
        } finally {
          clearTimeout(reloj);
        }
        const texto = t.segmentos.join(' ').replace(/\s+/g, ' ').trim();
        if (!texto) throw new VozNoDisponible('sin_transcripcion', 'No se entendió lo que dijiste');
        return { texto };
      } finally {
        soltar(t);
        if (turno === t) turno = null;
      }
    },

    cancelar() {
      soltar(turno);
      turno = null;
      usandoSimulada = false;
      simulada.cancelar();
    },

    cerrar() {
      this.cancelar();
    },
  };

  function recibir(t: Turno, data: unknown) {
    let msg: { message_type?: string; text?: string; error?: string };
    try {
      msg = JSON.parse(String(data)) as typeof msg;
    } catch {
      return;
    }
    const tipo = msg.message_type ?? '';
    if (tipo === 'session_started') {
      t.alIniciar?.();
      return;
    }
    if (tipo === 'partial_transcript') {
      t.parcial = msg.text ?? '';
      opciones.onParcial?.([...t.segmentos, t.parcial].join(' ').replace(/\s+/g, ' ').trim());
      return;
    }
    if (tipo === 'committed_transcript') {
      const texto = (msg.text ?? '').trim();
      if (texto) t.segmentos.push(texto);
      t.parcial = '';
      opciones.onParcial?.(t.segmentos.join(' '));
      // Puede haber confirmaciones automáticas antes de soltar; la de nuestro `commit` cierra el turno.
      if (t.terminando) t.alFinal?.();
      return;
    }
    if (ERRORES.has(tipo)) fallar(t, motivoDe(tipo), msg.error ?? tipo);
  }

  function empujar(t: Turno, pcm: Int16Array) {
    if (t.fallo || t.terminando) return;
    t.cola.push(pcm);
    t.enCola += pcm.length;
    if (t.enCola >= MUESTRAS_POR_TROZO) enviar(t, false);
  }

  function enviar(t: Turno, commit: boolean) {
    const ws = t.ws;
    if (!ws || ws.readyState !== OPEN) {
      fallar(t, 'error', 'La conexión de voz no está abierta');
      return;
    }
    const pcm = new Int16Array(t.enCola);
    let o = 0;
    for (const p of t.cola) {
      pcm.set(p, o);
      o += p.length;
    }
    t.cola = [];
    t.enCola = 0;
    if (!commit && pcm.length === 0) return;
    ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: pcm.length ? pcmBase64(pcm) : '', commit, sample_rate: SCRIBE_HZ }));
  }
}

interface Turno {
  stream: MediaStream;
  ws: SocketLike | null;
  captura: Captura | null;
  cola: Int16Array[];
  enCola: number;
  parcial: string;
  segmentos: string[];
  listo: boolean;
  terminando: boolean;
  cerrando: boolean;
  fallo: VozNoDisponible | null;
  alIniciar: (() => void) | null;
  alFinal: (() => void) | null;
  alFallar: (e: VozNoDisponible) => void;
}

function nuevoTurno(stream: MediaStream): Turno {
  return {
    stream,
    ws: null,
    captura: null,
    cola: [],
    enCola: 0,
    parcial: '',
    segmentos: [],
    listo: false,
    terminando: false,
    cerrando: false,
    fallo: null,
    alIniciar: null,
    alFinal: null,
    alFallar: () => undefined,
  };
}

function stopStream(stream: MediaStream) {
  stream.getTracks().forEach((tr) => tr.stop());
}

/** Suelta micrófono, captura y WebSocket del turno. */
function soltar(t: Turno | null) {
  if (!t) return;
  t.captura?.detener();
  t.captura = null;
  t.cerrando = true;
  const ws = t.ws;
  t.ws = null;
  if (ws) {
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
    try {
      ws.close(1000, 'fin del turno');
    } catch {
      /* ya cerrado */
    }
  }
  stopStream(t.stream);
}

// ---------- captura del micrófono a PCM 16 kHz ----------

/** Proceso de audio en un AudioWorklet (módulo en línea): manda los cuadros Float32 al hilo principal. */
const WORKLET = `class SgPcm extends AudioWorkletProcessor {
  process(inputs) { const c = inputs[0] && inputs[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
}
registerProcessor('sg-pcm', SgPcm);`;

/** Reduce de la frecuencia del micrófono a 16 kHz promediando, y pasa a enteros de 16 bits. */
export function crearRemuestreo(entradaHz: number, salidaHz = SCRIBE_HZ) {
  const paso = entradaHz / salidaHz;
  let resto: Float32Array = new Float32Array(0);
  return (cuadro: Float32Array): Int16Array => {
    const buf = new Float32Array(resto.length + cuadro.length);
    buf.set(resto);
    buf.set(cuadro, resto.length);
    const n = Math.floor(buf.length / paso);
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * paso);
      const b = Math.max(a + 1, Math.floor((i + 1) * paso));
      let s = 0;
      for (let k = a; k < b; k++) s += buf[k]!;
      const v = Math.max(-1, Math.min(1, s / (b - a)));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    resto = buf.slice(Math.floor(n * paso));
    return out;
  };
}

export const capturaPcm16k: AbrirCaptura = async (stream, alPcm) => {
  const ctx = new AudioContext();
  const fuente = ctx.createMediaStreamSource(stream);
  const remuestrear = crearRemuestreo(ctx.sampleRate);
  const entregar = (f: Float32Array) => {
    const pcm = remuestrear(f);
    if (pcm.length) alPcm(pcm);
  };
  let nodo: AudioNode;
  if (ctx.audioWorklet) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const w = new AudioWorkletNode(ctx, 'sg-pcm');
    w.port.onmessage = (ev: MessageEvent<Float32Array>) => entregar(ev.data);
    nodo = w;
  } else {
    // Navegadores sin AudioWorklet: ScriptProcessor (obsoleto, pero disponible).
    const sp = ctx.createScriptProcessor(4096, 1, 1);
    sp.onaudioprocess = (ev) => entregar(new Float32Array(ev.inputBuffer.getChannelData(0)));
    nodo = sp;
  }
  // Conectado a un destino mudo para que el grafo procese sin oírse por los parlantes.
  const mudo = ctx.createGain();
  mudo.gain.value = 0;
  fuente.connect(nodo);
  nodo.connect(mudo);
  mudo.connect(ctx.destination);
  if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
  return {
    detener() {
      fuente.disconnect();
      nodo.disconnect();
      mudo.disconnect();
      void ctx.close().catch(() => undefined);
    },
  };
};
