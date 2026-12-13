import { getCaseContent } from '@servigov/ai';

/*
 * Segunda pasada de la voz: ElevenLabs Scribe transcribe en vivo (texto parcial y fin de turno) y,
 * al cerrar el turno, Gemini (Vertex AI, sin llaves: cuenta de servicio de Cloud Run) vuelve a
 * transcribir el audio completo con el contexto del caso. Si Gemini tarda o falla, se usa el texto
 * en vivo. El audio no se guarda.
 */

export interface Transcriptor {
  /** `pcm`: PCM 16 bits, mono, 16 kHz. Devuelve null si no hay voz entendible o falla. */
  transcribir(input: { pcm: Uint8Array; contexto: string; borrador?: string }): Promise<string | null>;
}

const SIN_VOZ = '[SIN_VOZ]';
const METADATA_TOKEN = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

type Fetch = typeof fetch;

/** WAV mínimo (cabecera RIFF) para PCM 16 bits mono a 16 kHz. */
export function wavDePcm(pcm: Uint8Array, hz = 16000): Uint8Array {
  const h = new DataView(new ArrayBuffer(44));
  const txt = (o: number, s: string) => [...s].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  h.setUint32(4, 36 + pcm.byteLength, true);
  txt(8, 'WAVEfmt ');
  h.setUint32(16, 16, true);
  h.setUint16(20, 1, true);
  h.setUint16(22, 1, true);
  h.setUint32(24, hz, true);
  h.setUint32(28, hz * 2, true);
  h.setUint16(32, 2, true);
  h.setUint16(34, 16, true);
  txt(36, 'data');
  h.setUint32(40, pcm.byteLength, true);
  const out = new Uint8Array(44 + pcm.byteLength);
  out.set(new Uint8Array(h.buffer), 0);
  out.set(pcm, 44);
  return out;
}

/** Instrucción para Gemini: transcribir tal cual, con el vocabulario de trámites, sin inventar. */
export function instruccion(contexto: string, borrador = ''): string {
  return [
    'Transcribe al español, palabra por palabra y tal cual se dijo, TODO lo que dice en el audio un servidor público de Bogotá',
    'que atiende a una persona en una práctica de atención a la ciudadanía.',
    'Incluye todas las frases, también las cortas y las que van después de una pausa.',
    'Corrige solo la puntuación. No resumas, no completes frases ni agregues nada. Escribe horas y cifras como se dijeron.',
    'Vocabulario frecuente: SuperCADE, RedCADE, Línea 195, Bogotá te escucha, impuesto predial, ICA, Secretaría de Hacienda,',
    'Catastro, Sisbén, cédula, certificado de residencia, radicado, derecho de petición, recibo de servicios públicos.',
    contexto ? `Contexto de la conversación: ${contexto}` : '',
    borrador ? `Borrador automático en vivo (puede tener errores; úsalo solo como pista, manda el audio): «${borrador}».` : '',
    `Solo si en el audio no se dice ninguna palabra, responde exactamente ${SIN_VOZ}.`,
    'Responde solo con el texto transcrito.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Contexto breve: el caso de la práctica (si `refId` es un caso) y lo último que dijo el personaje. */
export function contextoDe(refId: string | undefined, ultimo: string | undefined): string {
  const caso = refId ? getCaseContent(refId) : undefined;
  const partes = [caso ? `Caso «${caso.titulo}».` : '', ultimo ? `La otra persona acaba de decir: «${ultimo.slice(0, 300)}».` : ''];
  return partes.filter(Boolean).join(' ');
}

export interface GeminiConfig {
  proyecto: string;
  ubicacion?: string;
  modelo?: string;
  /** Token fijo (pruebas o desarrollo); en Cloud Run se pide al servidor de metadatos. */
  token?: string;
  fetch?: Fetch;
  timeoutMs?: number;
}

export class GeminiTranscriptor implements Transcriptor {
  private cache: { token: string; vence: number } | null = null;
  /** Por qué falló la última vez (para el registro, sin contenido): http, sin_voz, tiempo o red. */
  ultimoError: string | null = null;
  constructor(private readonly c: GeminiConfig) {}

  private async token(f: Fetch): Promise<string> {
    if (this.c.token) return this.c.token;
    if (this.cache && this.cache.vence > Date.now()) return this.cache.token;
    const r = await f(METADATA_TOKEN, { headers: { 'Metadata-Flavor': 'Google' } });
    if (!r.ok) throw new Error(`metadata ${r.status}`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.cache = { token: j.access_token, vence: Date.now() + (j.expires_in - 60) * 1000 };
    return j.access_token;
  }

  async transcribir({ pcm, contexto, borrador }: { pcm: Uint8Array; contexto: string; borrador?: string }): Promise<string | null> {
    const f = this.c.fetch ?? fetch;
    const ubicacion = this.c.ubicacion ?? 'global';
    const host = ubicacion === 'global' ? 'aiplatform.googleapis.com' : `${ubicacion}-aiplatform.googleapis.com`;
    const modelo = this.c.modelo ?? 'gemini-3.5-flash-lite';
    const url = `https://${host}/v1/projects/${this.c.proyecto}/locations/${ubicacion}/publishers/google/models/${modelo}:generateContent`;
    const ctrl = new AbortController();
    const reloj = setTimeout(() => ctrl.abort(), this.c.timeoutMs ?? 2200);
    try {
      const r = await f(url, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { authorization: `Bearer ${await this.token(f)}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: Buffer.from(wavDePcm(pcm)).toString('base64') } }, { text: instruccion(contexto, borrador) }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 400, thinkingConfig: { thinkingBudget: 0 } },
        }),
      });
      if (!r.ok) {
        this.ultimoError = `http ${r.status}`;
        return null;
      }
      const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const texto = (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('').trim();
      if (!texto || texto.includes(SIN_VOZ)) {
        this.ultimoError = 'sin_voz';
        return null;
      }
      this.ultimoError = null;
      return texto;
    } catch (e) {
      this.ultimoError = e instanceof Error && e.name === 'AbortError' ? 'tiempo' : 'red';
      return null;
    } finally {
      clearTimeout(reloj);
    }
  }
}

/** `VOZ_REFINAR=gemini` y `VERTEX_PROJECT` encienden la segunda pasada; si no, solo el texto en vivo. */
export function crearTranscriptor(env: Record<string, string | undefined>): Transcriptor | undefined {
  if (env.VOZ_REFINAR !== 'gemini' || !env.VERTEX_PROJECT) return undefined;
  return new GeminiTranscriptor({
    proyecto: env.VERTEX_PROJECT,
    ...(env.VERTEX_LOCATION ? { ubicacion: env.VERTEX_LOCATION } : {}),
    ...(env.GEMINI_STT_MODEL ? { modelo: env.GEMINI_STT_MODEL } : {}),
    ...(env.VERTEX_ACCESS_TOKEN ? { token: env.VERTEX_ACCESS_TOKEN } : {}),
  });
}
