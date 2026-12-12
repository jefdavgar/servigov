import type Anthropic from '@anthropic-ai/sdk';
import {
  ReportTriage,
  type CaseFromReportDraft,
  type ReportCaseDrafter,
  type ReportTriager,
  type ReportTriageResult,
} from '@servigov/contracts';
import { z } from 'zod';
import {
  DRAFT_SCHEMA,
  draftSystemPrompt,
  draftUserPrompt,
  retryPrompt,
  TRIAGE_SCHEMA,
  triageSystemPrompt,
  triageUserPrompt,
} from '../prompts/reportes';
import { callClaudeJson, ClaudeRefusalError, type ClaudeClient, type JsonCall } from '../real/claude';
import { extractJson } from '../rules';
import { NOMBRE_TAPADO, riesgoPorReglas, taparNombres, taparNombresConocidos } from './nombres';

/*
 * Triage y borrador de caso con Claude (modelo rápido), con el patrón del evaluador:
 * JSON → esquema zod → reglas en código; si falla, un reintento con los errores; luego
 * `ReportAiError` (la API guarda el reporte sin sugerencia). Un rechazo del modelo cuenta
 * como intento fallido; los errores de red o de la API se propagan.
 */

/** Intentos totales: el primero y un reintento con los errores de validación. */
export const REPORT_AI_ATTEMPTS = 2;

export class ReportAiError extends Error {
  constructor(
    readonly etapa: 'triage' | 'borrador',
    readonly motivos: string[],
  ) {
    super(`La IA no produjo un ${etapa} válido: ${motivos.join(' | ')}`);
    this.name = 'ReportAiError';
  }
}

type Check<T> = { ok: true; valor: T } | { ok: false; errores: string[] };

const parseJson = <S extends z.ZodType>(schema: S, raw: string): Check<z.output<S>> => {
  let data: unknown;
  try {
    data = extractJson(raw);
  } catch (e) {
    return { ok: false, errores: [`json_invalido: ${(e as Error).message}`] };
  }
  const r = schema.safeParse(data);
  if (r.success) return { ok: true, valor: r.data };
  const detalle = r.error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`)
    .join('; ');
  return { ok: false, errores: [`esquema_invalido: ${detalle}`] };
};

const conReintento = async <T>(
  client: ClaudeClient,
  call: Omit<JsonCall, 'messages'> & { user: string },
  etapa: ReportAiError['etapa'],
  check: (raw: string) => Check<T>,
): Promise<T> => {
  const { user, ...base } = call;
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: user }];
  const motivos: string[] = [];
  for (let intento = 1; intento <= REPORT_AI_ATTEMPTS; intento++) {
    let raw: string;
    try {
      raw = await callClaudeJson(client, { ...base, messages });
    } catch (e) {
      if (!(e instanceof ClaudeRefusalError)) throw e;
      motivos.push(`intento ${intento}: rechazo_modelo`);
      continue;
    }
    const r = check(raw);
    if (r.ok) return r.valor;
    motivos.push(...r.errores.map((e) => `intento ${intento}: ${e}`));
    messages.push({ role: 'assistant', content: raw || '{}' }, { role: 'user', content: retryPrompt(r.errores) });
  }
  throw new ReportAiError(etapa, motivos);
};

// ---------- triage ----------

const comparable = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const MAX_NOMBRE = 60;

/**
 * Comprueba que `redactado` sea `original` con algunos tramos cambiados por `[nombre]` y nada
 * más (sin espacios de más). Devuelve los tramos tapados: son los nombres que vio el modelo.
 */
export const tramosTapados = (original: string, redactado: string): { ok: true; nombres: string[] } | { ok: false; error: string } => {
  const o = comparable(original);
  const partes = comparable(comparable(redactado).replace(/(?:\[nombre\]\s*){2,}/g, `${NOMBRE_TAPADO} `)).split(NOMBRE_TAPADO);
  const alterado = (detalle: string) => ({ ok: false as const, error: `texto_alterado: ${detalle}` });
  if (partes.length === 1) return o === partes[0] ? { ok: true, nombres: [] } : alterado('el texto debe quedar igual salvo los nombres tapados');
  if (!o.startsWith(partes[0]!)) return alterado('cambió el comienzo del texto');
  const nombres: string[] = [];
  let pos = partes[0]!.length;
  for (let i = 1; i < partes.length; i++) {
    const seg = partes[i]!;
    const ultimo = i === partes.length - 1;
    const idx = ultimo ? (o.endsWith(seg) ? o.length - seg.length : -1) : o.indexOf(seg, pos + 1);
    if (idx <= pos) return alterado(`no se encuentra «${seg.slice(0, 40)}» después del nombre tapado`);
    const tapado = o.slice(pos, idx).trim();
    if (!/\p{L}/u.test(tapado) || tapado.length > MAX_NOMBRE || tapado.split(/\s+/).length > 6 || /\d/.test(tapado)) {
      return alterado(`«${tapado.slice(0, 40)}» no parece un nombre propio`);
    }
    if (!/^\[[^\]]+\]$/.test(tapado)) nombres.push(tapado);
    pos = idx + seg.length;
  }
  return { ok: true, nombres };
};

const TriageIa = ReportTriage.extend({ textoRedactado: z.string().trim().min(1) }).strict();
const MAX_RESUMEN = 300;

export class ClaudeReportTriager implements ReportTriager {
  constructor(
    private readonly client: ClaudeClient,
    private readonly model: string,
  ) {}

  async triage({ texto }: { texto: string }): Promise<ReportTriageResult> {
    return conReintento(
      this.client,
      { model: this.model, system: triageSystemPrompt(), user: triageUserPrompt(texto), schema: TRIAGE_SCHEMA, maxTokens: 4000, effort: 'low' },
      'triage',
      (raw) => {
        const p = parseJson(TriageIa, raw);
        if (!p.ok) return p;
        const tramos = tramosTapados(texto, p.valor.textoRedactado);
        if (!tramos.ok) return { ok: false, errores: [tramos.error] };
        // Red de seguridad: un nombre tapado una vez se tapa en todas partes, y además las reglas.
        const tapar = (s: string) => taparNombres(taparNombresConocidos(s.normalize('NFC'), tramos.nombres));
        const { textoRedactado, ...sugerencia } = p.valor;
        const resumen = tapar(sugerencia.resumen);
        return {
          ok: true,
          valor: {
            textoRedactado: tapar(textoRedactado),
            triage: ReportTriage.parse({
              ...sugerencia,
              resumen: resumen.length <= MAX_RESUMEN ? resumen : `${resumen.slice(0, MAX_RESUMEN - 1)}…`,
              riesgo: sugerencia.riesgo || riesgoPorReglas(texto),
            }),
          },
        };
      },
    );
  }
}

// ---------- borrador de caso ----------

const CasoIa = z.strictObject({
  titulo: z.string().trim().min(1).max(120),
  personaSimulada: z.string().trim().min(1).refine((p) => p.includes(','), 'Nombre ficticio seguido de coma'),
  situacion: z.string().trim().min(1).max(1200),
  objetivo: z.string().trim().min(1).max(600),
});

const DATO_PERSONAL = [/\d[\d\s.-]{4,}\d/, /[\w.+-]+@[\w-]+\.[\w.-]+/];

/** El borrador no puede traer marcadores ni datos que parezcan de una persona real. */
export const problemasDelBorrador = (c: CaseFromReportDraft): string[] =>
  (Object.entries(c) as [keyof CaseFromReportDraft, string][]).flatMap(([campo, v]) => [
    ...(/\[[^\]]*\]/.test(v) ? [`marcador: ${campo} trae un marcador entre corchetes; usa datos ficticios`] : []),
    ...(DATO_PERSONAL.some((r) => r.test(v)) ? [`dato_personal: ${campo} trae un número o correo`] : []),
  ]);

export class ClaudeReportCaseDrafter implements ReportCaseDrafter {
  constructor(
    private readonly client: ClaudeClient,
    private readonly model: string,
  ) {}

  async draft(input: { textoRedactado: string; triage: ReportTriage }): Promise<CaseFromReportDraft> {
    return conReintento(
      this.client,
      {
        model: this.model,
        system: draftSystemPrompt(),
        user: draftUserPrompt(input.textoRedactado, input.triage),
        schema: DRAFT_SCHEMA,
        maxTokens: 4000,
        effort: 'medium',
      },
      'borrador',
      (raw) => {
        const p = parseJson(CasoIa, raw);
        if (!p.ok) return p;
        const errores = problemasDelBorrador(p.valor);
        return errores.length ? { ok: false, errores } : { ok: true, valor: p.valor };
      },
    );
  }
}
