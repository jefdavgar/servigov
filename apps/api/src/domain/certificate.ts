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

export interface CertifiedPractice {
  unitId: string;
  attempt: Pick<Attempt, 'estado' | 'id'>;
  revision: Pick<HumanReview, 'totalFinal' | 'mentorId' | 'revisadoEn'> | null;
}

/** Por cada unidad lograda: el último intento validado por una persona con nota ≥ umbral, y quién lo validó. */
export function certifiedUnits(input: { units: readonly { unitId: string }[]; umbral: number; practices: readonly CertifiedPractice[] }) {
  return input.units.flatMap((u) => {
    const best = input.practices
      .filter((p) => p.unitId === u.unitId && isHumanValidated(p.attempt.estado) && p.revision && p.revision.totalFinal >= input.umbral)
      .toSorted((a, b) => a.revision!.revisadoEn.localeCompare(b.revision!.revisadoEn))
      .at(-1);
    return best ? [{ unitId: u.unitId, attemptId: best.attempt.id, mentorId: best.revision!.mentorId, validadoEn: best.revision!.revisadoEn }] : [];
  });
}

/** `validadoPor` del certificado: la persona de la validación más reciente. */
export const lastValidator = (units: readonly { mentorId: string; validadoEn: string }[]): string | null =>
  units.toSorted((a, b) => a.validadoEn.localeCompare(b.validadoEn)).at(-1)?.mentorId ?? null;

/** Base32 de Crockford (sin I, L, O, U). */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Código verificable `SG-XXXX-XXXX` (40 bits). `rand(n)` devuelve un entero en [0, n). */
export function certificateCode(rand: (n: number) => number): string {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[rand(ALPHABET.length) % ALPHABET.length]).join('');
  return `SG-${part()}-${part()}`;
}

export const normalizeCode = (code: string): string => code.trim().toUpperCase();

export const notReadyReason = (r: { ok: boolean; unidadesPendientes: readonly string[] }) =>
  r.unidadesPendientes.length > 0 ? ('faltan_unidades_validadas' as const) : ('sin_unidades_logradas' as const);
