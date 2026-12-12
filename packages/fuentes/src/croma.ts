import { z } from 'zod';
import {
  BuscarEntidadesInput,
  BuscarTramitesInput,
  Entidad,
  FichaTramite,
  TramiteResumen,
  type Canal,
  type Costos,
  type EnLinea,
  type Fuentes,
  type Resultados,
} from './esquemas';

/*
 * Variante `real`: API REST de Croma (https://docs.usecroma.com).
 * - Base `https://api.croma.run`; toda operación es `POST` con cuerpo JSON y
 *   `Authorization: Bearer <llave de organización>` (docs: /authentication).
 * - Rutas y cuerpos tomados del OpenAPI oficial (https://usecroma.com/openapi.json,
 *   mismo documento que https://api.croma.run/openapi) y de la guía SUIT/SIGEP:
 *     /co/suit/procedures-search/v1  · /co/suit/procedure/v1
 *     /co/sigep/entities-search/v1   · /co/sigep/entity/v1
 *   DOCUMENTADAS pero AÚN NO PROBADAS CON LLAVE (sin créditos al escribir esto).
 * - Respuesta `{ data: {...} }`; error `{ error: { type, code, message } }`.
 * - `X-RateLimit-Remaining` = créditos que quedan (docs: /credits); se informa en `onSaldo`.
 * - Búsquedas SUIT/SIGEP = «dataset» (1 crédito); la ficha SUIT también (1 crédito).
 */

export const CROMA_BASE_URL = 'https://api.croma.run';

export const CROMA_RUTAS = {
  buscarTramites: '/co/suit/procedures-search/v1',
  fichaTramite: '/co/suit/procedure/v1',
  buscarEntidades: '/co/sigep/entities-search/v1',
} as const;

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(nombre: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export class CromaError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly ruta: string,
  ) {
    super(`Croma ${status} ${code} en ${ruta}: ${message}`);
    this.name = 'CromaError';
  }
}

// ---------- respuestas de Croma (solo lo que se usa; el resto se ignora) ----------
const s = z.string().nullable();
const CromaProcedure = z.object({
  id: z.string(),
  name: s,
  purpose: s,
  result: s,
  time_to_obtain: s,
  entity_code: s,
  entity_name: s,
  municipality_code: s,
  municipality_name: s,
  online: s,
  online_url: s,
  entity_url: s,
  modified_at: s,
  official_url: z.string(),
});
type CromaProcedure = z.infer<typeof CromaProcedure>;

const CromaSearch = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.object({ as_of: s, total: z.number(), results: z.array(item) }) });

const CromaProcedureDetail = z.object({
  data: z.object({
    as_of: s,
    found: z.boolean(),
    procedure: CromaProcedure.extend({
      content: z.object({ text: z.string(), has_more: z.boolean(), next_offset: z.number().nullable() }).nullable(),
    }).nullable(),
  }),
});

const CromaEntity = z.object({
  entity_id: z.number(),
  sigep_code: s,
  name: z.string(),
  nit: s,
  government_order: s,
  administrative_sector: s,
  legal_nature: s,
  department: s,
  municipality: s,
  website: s,
});
type CromaEntity = z.infer<typeof CromaEntity>;

// ---------- normalización ----------
const urlONull = (u: string | null): string | null => {
  if (!u) return null;
  const conEsquema = /^https?:\/\//i.test(u) ? u : `https://${u}`;
  return z.url().safeParse(conEsquema).success ? conEsquema : null;
};

const enLinea = (v: string | null): EnLinea | null => {
  const m = (v ?? '').toUpperCase();
  return m === 'TOTALMENTE' ? 'totalmente' : m === 'PARCIALMENTE' ? 'parcialmente' : m === 'NO' ? 'no' : null;
};

export const normalizarResumen = (p: CromaProcedure, asOf: string | null): TramiteResumen =>
  TramiteResumen.parse({
    id: p.id,
    fuente: 'suit',
    nombre: p.name?.trim() || `Trámite ${p.id}`,
    entidad: { nombre: p.entity_name?.trim() || 'Entidad sin nombre', codigo: p.entity_code },
    municipio:
      p.municipality_code && /^\d{5}$/.test(p.municipality_code)
        ? { codigoDane: p.municipality_code, nombre: p.municipality_name ?? p.municipality_code }
        : null,
    proposito: p.purpose?.trim() || null,
    resultado: p.result?.trim() || null,
    tiempoDeObtencion: p.time_to_obtain?.trim() || null,
    enLinea: enLinea(p.online),
    enlaces: { govco: p.official_url, enLinea: urlONull(p.online_url), entidad: urlONull(p.entity_url) },
    actualizadoEn: p.modified_at,
    as_of: asOf,
    ejemplo: false,
  });

/**
 * Secciones del markdown de la ficha SUIT. HEURÍSTICO: la documentación dice que el texto
 * trae «purpose, audience, every step with its documents, conditions, channels, forms and
 * fees…», pero no publica los títulos exactos. Se clasifica por palabras del título y se
 * toman las viñetas; revisar con una ficha real cuando haya llave. El texto completo queda
 * en `contenido` para que una persona lo consulte.
 */
export const extraerSecciones = (markdown: string): { requisitos: string[]; costos: Costos; canales: Canal[] } => {
  const requisitos: string[] = [];
  const costos: string[] = [];
  const canales: Canal[] = [];
  let seccion: 'requisitos' | 'costos' | 'canales' | null = null;
  for (const linea of markdown.split(/\r?\n/)) {
    const titulo = /^\s*#{1,6}\s+(.+)$/.exec(linea)?.[1] ?? /^\s*\*\*(.+?)\*\*:?\s*$/.exec(linea)?.[1];
    if (titulo) {
      const t = titulo.toLowerCase();
      seccion = /requisit|document/.test(t)
        ? 'requisitos'
        : /cost|pago|tarifa|valor|derecho/.test(t)
          ? 'costos'
          : /canal|punto|atenci|d[oó]nde/.test(t)
            ? 'canales'
            : null;
      continue;
    }
    const item = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/.exec(linea)?.[1]?.trim();
    if (!item || !seccion) continue;
    if (seccion === 'requisitos') requisitos.push(item);
    else if (seccion === 'costos') costos.push(item);
    else {
      const l = item.toLowerCase();
      const tipo: Canal['tipo'] = /tel[eé]fon|l[ií]nea \d|call/.test(l)
        ? 'telefonico'
        : /l[ií]nea|virtual|web|portal|internet/.test(l)
          ? 'en_linea'
          : /correo|e-?mail/.test(l)
            ? 'correo'
            : /presencial|sede|oficina|punto|cade|ventanilla/.test(l)
              ? 'presencial'
              : 'otro';
      canales.push({ tipo, detalle: item });
    }
  }
  const textoCostos = costos.join(' ').toLowerCase();
  const gratuito = costos.length === 0 ? null : /gratuit|sin costo|no tiene costo|no genera costo/.test(textoCostos) ? true : null;
  return { requisitos, costos: { gratuito, detalle: costos }, canales };
};

const normalizarEntidad = (e: CromaEntity, asOf: string | null): Entidad =>
  Entidad.parse({
    id: String(e.entity_id),
    codigoSigep: e.sigep_code,
    nombre: e.name,
    nit: e.nit,
    orden: e.government_order,
    sector: e.administrative_sector,
    naturalezaJuridica: e.legal_nature,
    departamento: e.department,
    municipio: e.municipality,
    sitioWeb: urlONull(e.website),
    as_of: asOf,
    ejemplo: false,
  });

export interface CromaOpciones {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  /** Créditos que quedan según `X-RateLimit-Remaining`, tras cada llamada. */
  onSaldo?: (creditos: number, ruta: string) => void;
}

export class FuentesCroma implements Fuentes {
  readonly modo = 'real' as const;
  /** Último saldo de créditos visto (null hasta la primera respuesta). */
  creditosRestantes: number | null = null;
  private readonly fetch: FetchLike;
  private readonly baseUrl: string;

  constructor(private readonly opciones: CromaOpciones) {
    if (!opciones.apiKey) throw new Error('FuentesCroma necesita CROMA_API_KEY');
    this.fetch = opciones.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.baseUrl = opciones.baseUrl ?? CROMA_BASE_URL;
  }

  private async post(ruta: string, cuerpo: Record<string, unknown>): Promise<unknown> {
    const r = await this.fetch(`${this.baseUrl}${ruta}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.opciones.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const saldo = r.headers.get('x-ratelimit-remaining');
    if (saldo !== null && Number.isFinite(Number(saldo))) {
      this.creditosRestantes = Number(saldo);
      this.opciones.onSaldo?.(this.creditosRestantes, ruta);
    }
    if (!r.ok) {
      const texto = await r.text();
      let code = 'error_http';
      let message = texto.slice(0, 300);
      try {
        const e = (JSON.parse(texto) as { error?: { code?: string; message?: string } }).error;
        code = e?.code ?? code;
        message = e?.message ?? message;
      } catch {
        // cuerpo no JSON: se deja el texto
      }
      throw new CromaError(r.status, code, message, ruta);
    }
    return r.json();
  }

  async buscarTramites(input: BuscarTramitesInput): Promise<Resultados<TramiteResumen>> {
    const q = BuscarTramitesInput.parse(input);
    const res = CromaSearch(CromaProcedure).parse(
      await this.post(CROMA_RUTAS.buscarTramites, {
        query: q.texto,
        municipality_code: q.municipio,
        order: 'any',
        page: q.pagina,
        per_page: q.porPagina,
      }),
    ).data;
    return { as_of: res.as_of, total: res.total, resultados: res.results.map((p) => normalizarResumen(p, res.as_of)) };
  }

  async fichaTramite(id: string): Promise<FichaTramite | null> {
    const res = CromaProcedureDetail.parse(await this.post(CROMA_RUTAS.fichaTramite, { procedure_id: id })).data;
    if (!res.found || !res.procedure) return null;
    let texto = res.procedure.content?.text ?? '';
    // La documentación dice que casi todas caben en una respuesta; si no, se sigue leyendo.
    let siguiente = res.procedure.content?.has_more ? res.procedure.content.next_offset : null;
    for (let vueltas = 0; siguiente !== null && vueltas < 10; vueltas++) {
      const mas = CromaProcedureDetail.parse(
        await this.post(CROMA_RUTAS.fichaTramite, { procedure_id: id, offset: siguiente }),
      ).data.procedure?.content;
      texto += mas?.text ?? '';
      siguiente = mas?.has_more ? mas.next_offset : null;
    }
    const resumen = normalizarResumen(res.procedure, res.as_of);
    const secciones = extraerSecciones(texto);
    const canales: Canal[] = [...secciones.canales];
    if (resumen.enLinea && resumen.enLinea !== 'no' && !canales.some((c) => c.tipo === 'en_linea')) {
      canales.push({ tipo: 'en_linea', detalle: resumen.enlaces.enLinea ?? `Se puede hacer ${resumen.enLinea} en línea.` });
    }
    return FichaTramite.parse({ ...resumen, ...secciones, canales, contenido: texto || null });
  }

  async buscarEntidades(input: BuscarEntidadesInput): Promise<Resultados<Entidad>> {
    const q = BuscarEntidadesInput.parse(input);
    const res = CromaSearch(CromaEntity).parse(
      await this.post(CROMA_RUTAS.buscarEntidades, {
        query: q.texto,
        department: q.departamento,
        page: q.pagina,
        per_page: q.porPagina,
      }),
    ).data;
    return { as_of: res.as_of, total: res.total, resultados: res.results.map((e) => normalizarEntidad(e, res.as_of)) };
  }
}
