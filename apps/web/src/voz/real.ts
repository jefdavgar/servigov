import type { ApiClient, VoiceSessionResponse } from '@servigov/contracts';
import { crearVozSimulada } from './simulada';
import { cancelado, VozNoDisponible, type VozCliente, type VozMotivo, type VozOpciones } from './types';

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
/** Audio que se guarda mientras abre la conexión (para no perder las primeras palabras). */
const MAX_ANTES = SCRIBE_HZ * 5;
/** Silencio que cierra el turno en la llamada sin botones. */
export const VAD_SILENCIO_S = '1.0';
/** El medidor se actualiza cada ~100 ms de audio. */
const MUESTRAS_NIVEL = SCRIBE_HZ / 10;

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
  /** Silencio del micrófono (por nivel de audio) que cierra el turno en la llamada sin botones. */
  silencioFinMs?: number;
  /** Reloj (pruebas). */
  ahora?: () => number;
}

const OPEN = 1;

/** URL del WebSocket con la credencial de un solo uso (el navegador no puede mandar encabezados). */
export function scribeUrl(token: string, { url = SCRIBE_URL, modelo = SCRIBE_MODELO, vad = false }: { url?: string; modelo?: string; vad?: boolean } = {}) {
  const q = new URLSearchParams({
    token,
    model_id: modelo,
    audio_format: `pcm_${SCRIBE_HZ}`,
    language_code: 'es',
    commit_strategy: vad ? 'vad' : 'manual',
  });
  if (vad) q.set('vad_silence_threshold_secs', VAD_SILENCIO_S);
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

/**
 * Fin de turno en la llamada sin botones: Scribe confirma el texto tras 1 s de silencio, pero el turno
 * se cierra solo cuando el micrófono lleva SILENCIO_FIN_MS sin voz (medido por nivel de audio, que
 * reacciona al instante; el texto parcial llega tarde). Una pausa para pensar no corta la frase.
 */
export const SILENCIO_FIN_MS = 2000;
/** Si el texto no cambia en este tiempo, se cierra igual (ruido de fondo que parece voz). */
const TEXTO_QUIETO_MS = 4000;
/** Voz = nivel por encima de este múltiplo del ruido de fondo (y de un mínimo absoluto). */
const VOZ_SOBRE_PISO = 2.5;
const VOZ_MINIMA = 0.01;
/** Más de esto no se manda a la segunda pasada (60 s). */
const MAX_TURNO = SCRIBE_HZ * 60;
/** Si la segunda pasada tarda más, se usa el texto en vivo. */
export const REFINAR_MS = 2500;

export function crearVozReal(api: Pick<ApiClient, 'voiceSession' | 'voiceTranscribe'>, opciones: VozOpciones, deps: VozRealDeps = {}): VozCliente {
  const Ws: SocketCtor | undefined = deps.WebSocket ?? (typeof WebSocket === 'undefined' ? undefined : (WebSocket as unknown as SocketCtor));
  const getUserMedia =
    deps.getUserMedia ??
    (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia ? (c: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(c) : undefined);
  const abrirCaptura = deps.abrirCaptura ?? (typeof AudioContext === 'undefined' ? undefined : capturaPcm16k);
  const espera = deps.esperaMs ?? 8000;
  const silencioFin = deps.silencioFinMs ?? SILENCIO_FIN_MS;
  const ahora = deps.ahora ?? (() => Date.now());
  // Con credencial simulada (API sin llave de ElevenLabs) los turnos se simulan.
  const simulada = crearVozSimulada(opciones);

  let turno: Turno | null = null;
  let usandoSimulada = false;
  // Cada `cancelar` cambia la época: una escucha que aún esperaba micrófono o credencial se descarta.
  let epoca = 0;
  // Turno cerrado cuyo texto se está afinando: si cancelan, no se entrega.
  let afinando: Turno | null = null;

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
      const mia = ++epoca;
      const vigente = () => mia === epoca;

      let stream: MediaStream;
      try {
        stream = await getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        const name = (e as { name?: string }).name;
        throw new VozNoDisponible(name === 'NotAllowedError' || name === 'SecurityError' ? 'permiso_negado' : 'sin_soporte', 'No se pudo abrir el micrófono');
      }
      if (!vigente()) {
        stopStream(stream);
        throw cancelado();
      }

      // Se graba desde ya: lo que se diga mientras llegan la credencial y la conexión no se pierde.
      const t = nuevoTurno(stream);
      turno = t;
      try {
        t.captura = await abrirCaptura(stream, (pcm) => empujar(t, pcm));
      } catch {
        soltar(t);
        turno = null;
        throw new VozNoDisponible('sin_soporte', 'No se pudo leer el audio del micrófono');
      }

      let credencial: VoiceSessionResponse;
      try {
        credencial = await api.voiceSession({ proposito: opciones.proposito, ...(opciones.refId ? { refId: opciones.refId } : {}) });
      } catch {
        soltar(t);
        if (turno === t) turno = null;
        throw new VozNoDisponible('sin_credencial', 'La API no entregó la credencial de voz');
      }
      if (!vigente()) {
        soltar(t);
        throw cancelado();
      }
      if (credencial.simulada) {
        // Modo simulado de la API: el micrófono se pidió de verdad, el texto es de guion.
        soltar(t);
        turno = null;
        usandoSimulada = true;
        await simulada.escuchar();
        return;
      }

      try {
        t.ws = new Ws(
          scribeUrl(credencial.token, { ...(deps.url ? { url: deps.url } : {}), ...(deps.modelo ? { modelo: deps.modelo } : {}), vad: !!opciones.manosLibres }),
        );
      } catch {
        soltar(t);
        throw new VozNoDisponible('error', 'No se pudo abrir la conexión de voz');
      }
      const ws = t.ws;
      const inicio = new Promise<void>((resolve, reject) => {
        t.alIniciar = resolve;
        t.alFallar = reject;
      });
      inicio.catch(() => undefined); // se atiende abajo; evita el aviso de rechazo sin manejar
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
        if (turno === t) turno = null;
        throw e;
      } finally {
        clearTimeout(reloj);
      }
      t.listo = true;
      vaciar(t);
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
        // En la llamada sin botones el servidor confirma por silencio: no se espera tanto la respuesta al «enviar ya».
        const reloj = setTimeout(() => {
          // Sin respuesta final: sirve lo último que se oyó, si hubo algo.
          if (t.parcial.trim()) {
            t.segmentos.push(t.parcial);
            t.alFinal?.();
          } else fallar(t, 'sin_transcripcion', 'No llegó la transcripción');
        }, opciones.manosLibres ? Math.min(espera, 1500) : espera);
        try {
          await final;
        } finally {
          clearTimeout(reloj);
        }
        const vivo = t.segmentos.join(' ').replace(/\s+/g, ' ').trim();
        if (!vivo) throw new VozNoDisponible('sin_transcripcion', 'No se entendió lo que dijiste');
        soltar(t);
        if (turno === t) turno = null;
        return { texto: await refinar(t, vivo) };
      } finally {
        soltar(t);
        if (turno === t) turno = null;
      }
    },

    cancelar() {
      epoca += 1;
      if (afinando) afinando.cancelado = true;
      afinando = null;
      if (turno && !turno.listo) turno.alFallar(cancelado());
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
      // Texto nuevo después de una confirmación = volvió a hablar (respaldo del nivel de audio).
      if (t.parcial.trim() && t.segmentos.length) t.ultimoTexto = ahora();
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
      else if (opciones.manosLibres && t.segmentos.length) {
        t.ultimoTexto = 0;
        t.ultimoCommit = ahora();
        vigilarFin(t);
      }
      return;
    }
    if (ERRORES.has(tipo)) fallar(t, motivoDe(tipo), msg.error ?? tipo);
  }

  /** El servidor confirmó el turno por silencio (llamada sin botones): se entrega el texto y se suelta todo. */
  function cerrarSolo(t: Turno) {
    t.gracia = null;
    if (t.terminando || t.soltado) return;
    t.terminando = true;
    const vivo = t.segmentos.join(' ').replace(/\s+/g, ' ').trim();
    soltar(t);
    if (turno === t) turno = null;
    void refinar(t, vivo).then((texto) => {
      if (!t.cancelado) opciones.onTurnoSolo?.(texto);
    });
  }

  /**
   * Segunda pasada: el audio completo del turno va a la API (Gemini con el contexto del caso).
   * Sin ella, si falla o tarda más de REFINAR_MS, se queda el texto en vivo.
   */
  async function refinar(t: Turno, vivo: string): Promise<string> {
    const transcribir = api.voiceTranscribe;
    if (!transcribir || t.todoN < SCRIBE_HZ / 2) return vivo;
    afinando = t;
    opciones.onProcesando?.();
    const pcm = new Int16Array(t.todoN);
    let o = 0;
    for (const p of t.todo) {
      pcm.set(p, o);
      o += p.length;
    }
    t.todo = [];
    const ultimo = opciones.ultimo?.();
    try {
      const r = await Promise.race([
        transcribir({
          proposito: opciones.proposito,
          ...(opciones.refId ? { refId: opciones.refId } : {}),
          audioBase64: pcmBase64(pcm),
          ...(ultimo ? { ultimo: ultimo.slice(0, 600) } : {}),
          ...(vivo ? { borrador: vivo.slice(0, 2000) } : {}),
        }),
        new Promise<null>((res) => setTimeout(() => res(null), REFINAR_MS)),
      ]);
      return r?.texto?.trim() || vivo;
    } catch {
      return vivo;
    } finally {
      if (afinando === t) afinando = null;
    }
  }

  /** Nivel cada ~100 ms: alimenta el medidor y la detección de voz (con ruido de fondo adaptativo). */
  function medir(t: Turno, pcm: Int16Array) {
    for (let i = 0; i < pcm.length; i++) t.nivelSuma += (pcm[i]! / 32768) ** 2;
    t.nivelN += pcm.length;
    if (t.nivelN >= MUESTRAS_NIVEL) {
      const rms = Math.sqrt(t.nivelSuma / t.nivelN);
      t.nivelSuma = 0;
      t.nivelN = 0;
      t.piso = t.piso === null || rms < t.piso ? rms : t.piso * 0.995 + rms * 0.005;
      if (rms > Math.max(t.piso * VOZ_SOBRE_PISO, VOZ_MINIMA)) t.ultimaVoz = ahora();
      opciones.onNivel?.(Math.min(1, rms * 6));
    }
  }

  /** Cierra el turno cuando ya hay texto confirmado y el micrófono lleva `silencioFin` sin voz. */
  function vigilarFin(t: Turno) {
    if (t.gracia) clearTimeout(t.gracia);
    const revisar = () => {
      t.gracia = null;
      if (t.terminando || t.soltado) return;
      const quieto = ahora() - Math.max(t.ultimaVoz, t.ultimoTexto);
      if (quieto >= silencioFin || ahora() - Math.max(t.ultimoCommit, t.ultimoTexto) >= TEXTO_QUIETO_MS) cerrarSolo(t);
      else t.gracia = setTimeout(revisar, Math.min(150, silencioFin - quieto));
    };
    t.gracia = setTimeout(revisar, Math.min(150, silencioFin));
  }

  function empujar(t: Turno, pcm: Int16Array) {
    if (t.fallo || t.terminando) return;
    medir(t, pcm);
    if (t.todoN + pcm.length <= MAX_TURNO) {
      t.todo.push(pcm);
      t.todoN += pcm.length;
    }
    t.cola.push(pcm);
    t.enCola += pcm.length;
    if (!t.listo) {
      while (t.enCola > MAX_ANTES && t.cola.length > 1) t.enCola -= t.cola.shift()!.length;
      return;
    }
    if (t.enCola >= MUESTRAS_POR_TROZO) enviar(t, false);
  }

  function juntar(t: Turno) {
    const pcm = new Int16Array(t.enCola);
    let o = 0;
    for (const p of t.cola) {
      pcm.set(p, o);
      o += p.length;
    }
    t.cola = [];
    t.enCola = 0;
    return pcm;
  }

  /** Al abrir la conexión: manda lo grabado mientras tanto, en trozos de ~250 ms. */
  function vaciar(t: Turno) {
    if (t.enCola === 0 || !t.ws || t.ws.readyState !== OPEN) return;
    const pcm = juntar(t);
    for (let o = 0; o < pcm.length; o += MUESTRAS_POR_TROZO) {
      const trozo = pcm.subarray(o, o + MUESTRAS_POR_TROZO);
      t.ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: pcmBase64(trozo), commit: false, sample_rate: SCRIBE_HZ }));
    }
  }

  function enviar(t: Turno, commit: boolean) {
    const ws = t.ws;
    if (!ws || ws.readyState !== OPEN) {
      fallar(t, 'error', 'La conexión de voz no está abierta');
      return;
    }
    const pcm = juntar(t);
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
  nivelSuma: number;
  nivelN: number;
  /** Todo el audio del turno, para la segunda pasada. */
  todo: Int16Array[];
  todoN: number;
  cancelado: boolean;
  soltado: boolean;
  /** Temporizador del fin de turno. */
  gracia: ReturnType<typeof setTimeout> | null;
  /** Ruido de fondo (RMS), última vez con voz y último cambio de texto (ms). */
  piso: number | null;
  ultimaVoz: number;
  ultimoTexto: number;
  ultimoCommit: number;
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
    nivelSuma: 0,
    nivelN: 0,
    todo: [],
    todoN: 0,
    cancelado: false,
    soltado: false,
    gracia: null,
    piso: null,
    ultimaVoz: 0,
    ultimoTexto: 0,
    ultimoCommit: 0,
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
  if (!t || t.soltado) return;
  t.soltado = true;
  if (t.gracia) clearTimeout(t.gracia);
  t.gracia = null;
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
