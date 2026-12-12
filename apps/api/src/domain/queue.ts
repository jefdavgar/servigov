import { LOW_CONFIDENCE_THRESHOLD, ReviewPriorityReason, type AiEvaluation, type AiFlag } from '@servigov/contracts';

/** Diferencia (puntos) con el promedio de intentos previos que sube un intento en la bandeja. */
export const BIG_DIFFERENCE = 20;

export function reviewPriority(input: {
  /** null = sin propuesta (evaluacion_invalida). */
  evaluacion: AiEvaluation | null;
  /** Banderas del intento puestas por el sistema. */
  systemFlags?: readonly AiFlag[];
  /** Notas de intentos anteriores de la persona (final si fue validada; si no, la de la IA). */
  previousTotals: readonly number[];
  certificateRequested: boolean;
}): ReviewPriorityReason[] {
  const { evaluacion: e, previousTotals, certificateRequested, systemFlags = [] } = input;
  const flags = new Set<AiFlag>([...(e?.banderas ?? []), ...systemFlags]);
  const out: ReviewPriorityReason[] = [];
  // Sin propuesta o con intento de manipulación, la confianza en la IA es mínima.
  if (!e || e.confianza < LOW_CONFIDENCE_THRESHOLD || ['baja_confianza', 'evaluacion_invalida', 'intento_manipulacion'].some((f) => flags.has(f as AiFlag))) {
    out.push('baja_confianza');
  }
  if (flags.has('posible_info_incorrecta')) out.push('posible_info_incorrecta');
  if (e && previousTotals.length > 0) {
    const avg = previousTotals.reduce((a, b) => a + b, 0) / previousTotals.length;
    if (Math.abs(e.total - avg) >= BIG_DIFFERENCE) out.push('diferencia_con_previos');
  }
  if (certificateRequested) out.push('solicitud_certificado');
  return out;
}

const ORDER = ReviewPriorityReason.options;
const rank = (reasons: readonly ReviewPriorityReason[]) =>
  reasons.length === 0 ? ORDER.length : Math.min(...reasons.map((r) => ORDER.indexOf(r)));

/** Resultado de Jev (track A de `packages/decisiones`). */
export type JevPriority = 'revision_prioritaria' | 'revision_normal' | 'persona';
/** Lo dudoso (persona) va antes que lo normal; sin sugerencia (Jev caído) al final del empate. */
const JEV_ORDER: readonly JevPriority[] = ['revision_prioritaria', 'persona', 'revision_normal'];
const jevRank = (p: JevPriority | undefined) => (p ? JEV_ORDER.indexOf(p) : JEV_ORDER.length);

/**
 * Orden de specs §3 regla 3 (manda siempre). Jev solo desempata dentro del mismo nivel;
 * luego, el más antiguo primero. Ordenar no cambia el estado de ningún intento.
 */
export function sortReviewQueue<
  T extends { prioridad: readonly ReviewPriorityReason[]; creadoEn: string; sugerencia?: { prioridad: JevPriority } | undefined },
>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) =>
      rank(a.prioridad) - rank(b.prioridad) ||
      jevRank(a.sugerencia?.prioridad) - jevRank(b.sugerencia?.prioridad) ||
      a.creadoEn.localeCompare(b.creadoEn),
  );
}

type Reading = 'yes' | 'no' | 'open';
const FLAG_REASONS = ['baja_confianza', 'certificado_solicitado', 'salto_grande'] as const;
const JUDGMENT_REASONS: Record<string, Partial<Record<Reading, string>>> = {
  intento_manipulacion: { yes: 'intento_manipulacion', open: 'intento_manipulacion_abierto' },
  info_coincide: { no: 'info_no_coincide', open: 'info_abierta' },
  siguiente_paso_claro: { no: 'siguiente_paso_no_claro', open: 'siguiente_paso_abierto' },
};

/** Señales de Jev como códigos estables para chips (banderas, juicios que preocupan, abiertos, Jev caído). */
export function jevReasons(s: { lecturas: Record<string, Reading>; error: string | null }): string[] {
  const out: string[] = FLAG_REASONS.filter((f) => s.lecturas[f] === 'yes');
  for (const [id, map] of Object.entries(JUDGMENT_REASONS)) {
    const r = s.lecturas[id];
    const code = r ? map[r] : undefined;
    if (code) out.push(code);
  }
  if (s.error) out.push('jev_no_disponible');
  return out;
}
