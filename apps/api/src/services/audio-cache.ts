import { randomBytes } from 'node:crypto';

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
}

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
