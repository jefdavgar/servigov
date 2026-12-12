import { CRITERIA, type CriterionId } from '@servigov/contracts';

/*
 * Diagnóstico (3 casos): reglas puras. Nunca produce una nota: solo fortalezas y focos
 * (nombres de criterio) para sugerir la ruta. Los números se usan aquí y no salen.
 */

/** Nombres que entiende Jev (track B) y que ve la persona. */
export const CRITERION_NAME: Record<CriterionId, string> = {
  empatia: 'empatía',
  claridad: 'claridad',
  informacion_correcta: 'información correcta',
  cierre: 'cierre',
};

export const STRENGTH_MIN = 75;
export const FOCUS_BELOW = 70;
/** Turnos del servidor por caso antes de pasar al siguiente aunque el ciudadano no cierre. */
export const MAX_TURNS_PER_CASE = 4;

export function diagnosticProfile(perCase: readonly (readonly { criterio: CriterionId; puntaje: number }[])[]) {
  const avg = CRITERIA.map((c) => {
    const xs = perCase.flatMap((s) => s.filter((x) => x.criterio === c).map((x) => x.puntaje));
    return { c, v: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null };
  }).filter((x): x is { c: CriterionId; v: number } => x.v !== null);
  return {
    fortalezas: avg.filter((x) => x.v >= STRENGTH_MIN).sort((a, b) => b.v - a.v).map((x) => CRITERION_NAME[x.c]),
    focos: avg.filter((x) => x.v < FOCUS_BELOW).sort((a, b) => a.v - b.v).map((x) => CRITERION_NAME[x.c]),
  };
}

export function advanceDiagnostic(s: { caso: number; total: number; terminado: boolean; turnosServidor: number }) {
  const done = s.terminado || s.turnosServidor >= MAX_TURNS_PER_CASE;
  if (!done) return { caso: s.caso, cambioDeCaso: false, listo: false };
  if (s.caso + 1 >= s.total) return { caso: s.caso, cambioDeCaso: false, listo: true };
  return { caso: s.caso + 1, cambioDeCaso: true, listo: false };
}

/** Lo que se salta al aplicar la sugerencia: solo opcionales que Jev propuso saltar. */
export const appliedSkips = (units: readonly { unitId: string; obligatoria: boolean }[], saltables: readonly string[]): string[] =>
  units.filter((u) => !u.obligatoria && saltables.includes(u.unitId)).map((u) => u.unitId);

export const routeReviewState = (aplicadas: readonly string[], elegidas: readonly string[]): 'confirmada' | 'ajustada' =>
  aplicadas.length === elegidas.length && aplicadas.every((x) => elegidas.includes(x)) ? 'confirmada' : 'ajustada';
