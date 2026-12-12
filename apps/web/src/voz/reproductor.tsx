import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { ChatMessage } from '@servigov/contracts';

/*
 * Respuestas habladas: cuando la API trae `audioUrl` en lo que dicen Sofía o el ciudadano,
 * se reproduce en orden. Mientras suena, la pantalla bloquea el botón de hablar. El texto
 * siempre se ve: si el audio falla o el navegador lo bloquea, se sigue leyendo sin más.
 */

/** Lo mínimo de `HTMLAudioElement` que se usa (las pruebas pasan uno falso). */
export interface AudioLike {
  play(): Promise<void> | void;
  pause(): void;
  onended: ((ev: Event) => unknown) | null;
  onerror: ((ev: Event | string) => unknown) | null;
}
export type CrearAudio = (url: string) => AudioLike;

export const crearAudioNavegador: CrearAudio = (url) => new Audio(url);

/** Si un audio no avisa que terminó en este tiempo, se suelta el micrófono igual. */
export const AUDIO_TOPE_MS = 60_000;

export class Reproductor {
  private cola: string[] = [];
  private actual: AudioLike | null = null;
  private tope: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly crear: CrearAudio,
    private readonly alCambiar: (hablando: boolean) => void,
    private readonly topeMs = AUDIO_TOPE_MS,
  ) {}

  /** Agrega a la cola y empieza si no estaba sonando nada. */
  reproducir(urls: readonly string[]) {
    if (urls.length === 0) return;
    this.cola.push(...urls);
    if (!this.actual) this.siguiente();
  }

  /** Corta lo que suena y vacía la cola (silenciar, colgar, pasar a chat). */
  detener() {
    this.cola = [];
    this.soltar();
    this.alCambiar(false);
  }

  private soltar() {
    if (this.tope) clearTimeout(this.tope);
    this.tope = null;
    const a = this.actual;
    this.actual = null;
    if (!a) return;
    a.onended = null;
    a.onerror = null;
    try {
      a.pause();
    } catch {
      /* ya no importa */
    }
  }

  private siguiente() {
    this.soltar();
    const url = this.cola.shift();
    if (!url) {
      this.alCambiar(false);
      return;
    }
    let a: AudioLike;
    try {
      a = this.crear(url);
    } catch {
      this.siguiente();
      return;
    }
    this.actual = a;
    const fin = () => {
      if (this.actual === a) this.siguiente();
    };
    a.onended = fin;
    // Audio vencido o caído: se salta; el texto ya está en pantalla.
    a.onerror = fin;
    this.tope = setTimeout(fin, this.topeMs);
    this.alCambiar(true);
    // Reproducción automática bloqueada por el navegador: no se insiste con el resto.
    const bloqueado = () => {
      if (this.actual === a) this.detener();
    };
    try {
      void Promise.resolve(a.play()).catch(bloqueado);
    } catch {
      bloqueado();
    }
  }
}

const ReproductorContext = createContext<CrearAudio>(crearAudioNavegador);

/** Cambia cómo se crea el audio (pruebas: audio falso). */
export function ReproductorProvider({ crear, children }: { crear: CrearAudio; children: ReactNode }) {
  return <ReproductorContext.Provider value={crear}>{children}</ReproductorContext.Provider>;
}

const SILENCIO_KEY = 'sg.silencio';
const leerSilencio = () => {
  try {
    return localStorage.getItem(SILENCIO_KEY) === '1';
  } catch {
    return false;
  }
};
const guardarSilencio = (v: boolean) => {
  try {
    if (v) localStorage.setItem(SILENCIO_KEY, '1');
    else localStorage.removeItem(SILENCIO_KEY);
  } catch {
    /* sin almacenamiento: queda solo en esta pantalla */
  }
};

/**
 * Voz de las respuestas en una llamada. `reproducir(mensajes)` toca los `audioUrl` de Sofía y
 * del ciudadano; `hablando` = suena algo (la pantalla bloquea el micrófono y dice «Hablando…»).
 * El silencio se recuerda en el navegador (solo «1», sin datos personales).
 */
export function useRespuestaHablada() {
  const crear = useContext(ReproductorContext);
  const [hablando, setHablando] = useState(false);
  const [silencio, setSilencio] = useState(leerSilencio);
  const silencioRef = useRef(silencio);
  const rep = useRef<Reproductor | null>(null);
  rep.current ??= new Reproductor(crear, setHablando);

  useEffect(() => {
    const r = rep.current;
    return () => r?.detener();
  }, []);

  const reproducir = useCallback((mensajes: readonly ChatMessage[]) => {
    if (silencioRef.current) return;
    rep.current?.reproducir(mensajes.filter((m) => m.isAi && m.audioUrl).map((m) => m.audioUrl!));
  }, []);

  const detener = useCallback(() => rep.current?.detener(), []);

  const alternarSilencio = useCallback(() => {
    const nuevo = !silencioRef.current;
    silencioRef.current = nuevo;
    setSilencio(nuevo);
    guardarSilencio(nuevo);
    if (nuevo) rep.current?.detener();
  }, []);

  return { hablando, silencio, reproducir, detener, alternarSilencio };
}

/** Botón de silenciar las respuestas habladas (alterna; el texto se sigue viendo). */
export function SilenciarBoton({ silencio, onClick }: { silencio: boolean; onClick: () => void }) {
  return (
    <button type="button" className="call__ctl" aria-label="Silenciar las respuestas" aria-pressed={silencio} onClick={onClick}>
      {silencio ? <VolumeX size={22} aria-hidden="true" /> : <Volume2 size={22} aria-hidden="true" />}
    </button>
  );
}
