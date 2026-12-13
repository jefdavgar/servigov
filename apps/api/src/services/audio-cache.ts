import { randomBytes } from 'node:crypto';
import type { TextToSpeechStream } from '@servigov/contracts';

/*
 * Audios de las respuestas habladas (Sofía y ciudadano simulado) en memoria del proceso.
 * Cada uno tiene un id aleatorio, una dueña (solo ella lo puede pedir) y vence a los 10 minutos.
 * Hay tope de cantidad y de bytes: al pasarse se descartan los más antiguos. No se guarda en
 * la base: el texto de la conversación es lo que cuenta; el audio es un extra efímero.
 */

export const AUDIO_TTL_MS = 10 * 60 * 1000;
export const AUDIO_MAX_ITEMS = 500;
export const AUDIO_MAX_BYTES = 64 * 1024 * 1024;
/** Un audio más grande que esto no se guarda (el turno sigue sin audio). */
export const AUDIO_MAX_ITEM_BYTES = 4 * 1024 * 1024;

export interface AudioEntry {
  ownerId: string;
  audio: Uint8Array;
  mimeType: string;
  venceEn: number;
  /** Mientras el audio se sigue generando: se puede leer por partes antes de que termine. */
  enVivo?: AudioEnVivo;
}

/**
 * Audio que llega por partes. Se consume apenas existe (no espera a que alguien lo pida) y lo
 * reparte a quien lo lea: lo que ya llegó de una vez y lo demás a medida que entra.
 */
export class AudioEnVivo {
  private readonly partes: Uint8Array[] = [];
  private bytes = 0;
  private terminado = false;
  private error: Error | null = null;
  private avisar = new Set<() => void>();
  /** Se cumple con el audio completo, o `null` si falló o pasó el tope. */
  readonly listo: Promise<Uint8Array | null>;

  constructor(fuente: Promise<TextToSpeechStream>, maxBytes: number) {
    this.listo = this.consumir(fuente, maxBytes);
  }

  private async consumir(fuente: Promise<TextToSpeechStream>, maxBytes: number): Promise<Uint8Array | null> {
    try {
      const { partes } = await fuente;
      for await (const parte of partes) {
        this.bytes += parte.byteLength;
        if (this.bytes > maxBytes) throw Object.assign(new Error('Audio demasiado grande'), { name: 'AudioTope' });
        this.partes.push(parte);
        this.despertar();
      }
      if (this.bytes === 0) throw Object.assign(new Error('Audio vacío'), { name: 'AudioVacio' });
      return unir(this.partes, this.bytes);
    } catch (e) {
      this.error = e instanceof Error ? e : new Error(String(e));
      return null;
    } finally {
      this.terminado = true;
      this.despertar();
    }
  }

  private despertar() {
    const a = this.avisar;
    this.avisar = new Set();
    for (const f of a) f();
  }

  /** Lee todo desde el principio, esperando lo que falte. Si falla antes de dar nada, lanza. */
  async *leer(): AsyncGenerator<Uint8Array> {
    let i = 0;
    for (;;) {
      while (i < this.partes.length) yield this.partes[i++]!;
      if (this.terminado) {
        if (this.error && i === 0) throw this.error;
        return;
      }
      await new Promise<void>((r) => this.avisar.add(r));
    }
  }

  /** Espera la primera parte (o el final): `false` si falló sin dar nada. */
  async primera(): Promise<boolean> {
    while (!this.partes.length && !this.terminado) await new Promise<void>((r) => this.avisar.add(r));
    return this.partes.length > 0;
  }

  get fallo(): Error | null {
    return this.error;
  }
}

const unir = (partes: Uint8Array[], total: number) => {
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of partes) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
};

export type AudioLookup = { estado: 'ok'; entry: AudioEntry } | { estado: 'no_encontrado' } | { estado: 'ajeno' };

export interface AudioCacheOptions {
  now?: () => Date;
  ttlMs?: number;
  maxItems?: number;
  maxBytes?: number;
  maxItemBytes?: number;
}

export class AudioCache {
  private readonly items = new Map<string, AudioEntry>();
  private bytes = 0;
  private readonly now: () => Date;
  private readonly ttlMs: number;
  private readonly maxItems: number;
  private readonly maxBytes: number;
  private readonly maxItemBytes: number;

  constructor(o: AudioCacheOptions = {}) {
    this.now = o.now ?? (() => new Date());
    this.ttlMs = o.ttlMs ?? AUDIO_TTL_MS;
    this.maxItems = o.maxItems ?? AUDIO_MAX_ITEMS;
    this.maxBytes = o.maxBytes ?? AUDIO_MAX_BYTES;
    this.maxItemBytes = o.maxItemBytes ?? AUDIO_MAX_ITEM_BYTES;
  }

  /** Guarda el audio y devuelve su id; `null` si está vacío o pasa el tope por audio. */
  put(ownerId: string, audio: Uint8Array, mimeType: string): string | null {
    if (audio.byteLength === 0 || audio.byteLength > this.maxItemBytes) return null;
    this.purgeExpired();
    const id = randomBytes(18).toString('base64url');
    this.items.set(id, { ownerId, audio, mimeType, venceEn: this.now().getTime() + this.ttlMs });
    this.bytes += audio.byteLength;
    // Map conserva el orden de inserción: el primero es el más antiguo.
    while (this.items.size > this.maxItems || this.bytes > this.maxBytes) {
      const oldest = this.items.keys().next().value;
      if (oldest === undefined) break;
      this.drop(oldest);
    }
    return id;
  }

  /**
   * Reserva un id para un audio que todavía se está generando y lo devuelve enseguida. Al terminar
   * queda como un audio normal; si falla, el id deja de existir (el texto sigue en la conversación).
   */
  putEnVivo(ownerId: string, fuente: Promise<TextToSpeechStream>, mimeType = 'audio/mpeg', alFallar?: (e: Error) => void): string {
    this.purgeExpired();
    const id = randomBytes(18).toString('base64url');
    const enVivo = new AudioEnVivo(fuente, this.maxItemBytes);
    this.items.set(id, { ownerId, audio: new Uint8Array(0), mimeType, venceEn: this.now().getTime() + this.ttlMs, enVivo });
    void enVivo.listo.then((audio) => {
      const e = this.items.get(id);
      if (!e || e.enVivo !== enVivo) return;
      if (!audio) {
        this.items.delete(id);
        if (enVivo.fallo) alFallar?.(enVivo.fallo);
        return;
      }
      e.audio = audio;
      delete e.enVivo;
      this.bytes += audio.byteLength;
      while (this.items.size > this.maxItems || this.bytes > this.maxBytes) {
        const oldest = this.items.keys().next().value;
        if (oldest === undefined) break;
        this.drop(oldest);
      }
    });
    return id;
  }

  /** Vencido o inexistente → `no_encontrado`; de otra persona → `ajeno` (sin entregar nada). */
  get(id: string, ownerId: string): AudioLookup {
    const entry = this.items.get(id);
    if (!entry) return { estado: 'no_encontrado' };
    if (entry.venceEn <= this.now().getTime()) {
      this.drop(id);
      return { estado: 'no_encontrado' };
    }
    if (entry.ownerId !== ownerId) return { estado: 'ajeno' };
    return { estado: 'ok', entry };
  }

  get size(): number {
    return this.items.size;
  }

  get totalBytes(): number {
    return this.bytes;
  }

  private purgeExpired() {
    const t = this.now().getTime();
    for (const [id, e] of this.items) if (e.venceEn <= t) this.drop(id);
  }

  private drop(id: string) {
    const e = this.items.get(id);
    if (!e) return;
    this.items.delete(id);
    this.bytes -= e.audio.byteLength;
  }
}
