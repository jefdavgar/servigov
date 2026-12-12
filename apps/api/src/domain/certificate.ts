import { isHumanValidated, type Attempt, type HumanReview } from '@servigov/contracts';

/** Una práctica de la persona en una unidad, con la revisión humana si la hay. */
export interface UnitPractice {
  unitId: string;
  attempt: Pick<Attempt, 'estado'>;
  revision: Pick<HumanReview, 'totalFinal'> | null;
}

/**
 * Unidad lograda = alguna práctica validada por una persona (estado validado y revisión
 * guardada) con nota final ≥ umbral de la ruta. La propuesta de la IA nunca cuenta.
 */
export const unitAchieved = (unitId: string, practices: readonly UnitPractice[], umbral: number): boolean =>
  practices.some(
    (p) => p.unitId === unitId && isHumanValidated(p.attempt.estado) && p.revision !== null && p.revision.totalFinal >= umbral,
  );

export interface CertificateInput {
  units: readonly { unitId: string; obligatoria: boolean }[];
  umbral: number;
  practices: readonly UnitPractice[];
}

/** Specs §3 regla 5: certificado solo con TODAS las obligatorias validadas por una persona. */
export function certificateEligibility({ units, umbral, practices }: CertificateInput) {
  const unidadesPendientes = units
    .filter((u) => u.obligatoria && !unitAchieved(u.unitId, practices, umbral))
    .map((u) => u.unitId);
  const anyAchieved = units.some((u) => unitAchieved(u.unitId, practices, umbral));
  return { ok: unidadesPendientes.length === 0 && anyAchieved, unidadesPendientes };
}
