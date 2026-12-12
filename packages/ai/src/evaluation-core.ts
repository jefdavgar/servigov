import {
  AiEvaluation,
  findMissingEvidence,
  LOW_CONFIDENCE_THRESHOLD,
  type AiFlag,
  type ChatMessage,
  type CriterionScore,
  type EvaluationInput,
  type EvaluationResult,
  type InvalidEvaluationResult,
} from '@servigov/contracts';
import type { Rubric } from './content';
import { extractJson, findManipulation, renderTranscript, servidorText } from './rules';

/*
 * Validación común de la salida del evaluador (mock y real):
 * JSON → esquema `AiEvaluation` → evidencias literales del servidor → momentos literales.
 * Lo que pase se normaliza (total por pesos de la rúbrica, banderas deterministas).
 */

export type CheckResult = { ok: true; evaluacion: AiEvaluation } | { ok: false; errores: string[] };

/** Total = promedio ponderado por los pesos de la rúbrica, redondeado. */
export const weightedTotal = (criterios: readonly CriterionScore[], rubrica: Rubric): number => {
  const peso = new Map(rubrica.criterios.map((c) => [c.id, c.peso]));
  const total = criterios.reduce((s, c) => s + c.puntaje * (peso.get(c.id) ?? 0), 0);
  return Math.max(0, Math.min(100, Math.round(total)));
};

const uniq = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** Banderas que no dependen del modelo: manipulación detectada y baja confianza. */
export const deterministicFlags = (
  transcripcion: readonly ChatMessage[],
  confianza: number | null,
): AiFlag[] => {
  const flags: AiFlag[] = [];
  if (findManipulation(transcripcion).length > 0) flags.push('intento_manipulacion');
  if (confianza !== null && confianza < LOW_CONFIDENCE_THRESHOLD) flags.push('baja_confianza');
  return flags;
};

export const checkEvaluation = (
  raw: string | unknown,
  transcripcion: readonly ChatMessage[],
  rubrica: Rubric,
): CheckResult => {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = extractJson(raw);
    } catch (e) {
      return { ok: false, errores: [`json_invalido: ${(e as Error).message}`] };
    }
  }
  const parsed = AiEvaluation.safeParse(data);
  if (!parsed.success) {
    const detalle = parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`)
      .join('; ');
    return { ok: false, errores: [`esquema_invalido: ${detalle}`] };
  }
  const ev = parsed.data;
  const errores: string[] = [];
  const faltan = findMissingEvidence(ev, servidorText(transcripcion));
  if (faltan.length > 0) errores.push(`evidencia_inexistente: ${faltan.join(', ')}`);
  const completo = renderTranscript(transcripcion);
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  const momentosMal = ev.momentos.filter((m) => !norm(completo).includes(norm(m.frase)));
  if (momentosMal.length > 0) errores.push(`momento_inexistente: ${momentosMal.map((m) => m.t).join(', ')}`);
  if (errores.length > 0) return { ok: false, errores };

  const banderas = uniq([
    ...ev.banderas.filter((b) => b !== 'evaluacion_invalida'),
    ...deterministicFlags(transcripcion, ev.confianza),
  ]);
  return { ok: true, evaluacion: { ...ev, total: weightedTotal(ev.criterios, rubrica), banderas } };
};

export const validResult = (evaluacion: AiEvaluation, modelo: string, rubrica: Rubric): EvaluationResult => ({
  estado: 'valida',
  evaluacion,
  modelo,
  versionRubrica: rubrica.version,
});

export const invalidResult = (
  input: Pick<EvaluationInput, 'transcripcion'>,
  motivos: string[],
  intentos: number,
  modelo: string,
  rubrica: Rubric,
): InvalidEvaluationResult => ({
  estado: 'invalida',
  evaluacion: null,
  banderas: uniq<AiFlag>(['evaluacion_invalida', ...deterministicFlags(input.transcripcion, null)]),
  motivos,
  intentos,
  modelo,
  versionRubrica: rubrica.version,
});

/** El evaluador solo trabaja con la versión de rúbrica cargada desde `content/`. */
export const assertRubricVersion = (input: EvaluationInput, rubrica: Rubric): void => {
  if (input.versionRubrica !== rubrica.version) {
    throw new Error(
      `Versión de rúbrica ${input.versionRubrica} no disponible; la vigente es ${rubrica.version}`,
    );
  }
};
