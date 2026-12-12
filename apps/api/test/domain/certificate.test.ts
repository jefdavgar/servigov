import { describe, expect, it } from 'vitest';
import { certificateEligibility } from '../../src/domain/certificate';
import { attempt, review } from './fixtures';

const units = [
  { unitId: 'u1', obligatoria: true },
  { unitId: 'u2', obligatoria: true },
  { unitId: 'u3', obligatoria: false },
];

const validated = (unitId: string, total: number) => ({
  unitId,
  attempt: attempt({ estado: 'validado' }),
  revision: review(total),
});

describe('certificateEligibility', () => {
  it('certifica solo si TODAS las obligatorias tienen práctica validada por una persona', () => {
    const r = certificateEligibility({ units, umbral: 70, practices: [validated('u1', 80), validated('u2', 90)] });
    expect(r).toEqual({ ok: true, unidadesPendientes: [] });
  });

  it('una obligatoria sin validar bloquea el certificado (aunque la IA la haya aprobado)', () => {
    const r = certificateEligibility({
      units,
      umbral: 70,
      practices: [
        validated('u1', 80),
        { unitId: 'u2', attempt: attempt({ estado: 'en_revision' }), revision: null },
        { unitId: 'u2', attempt: attempt({ estado: 'propuesta_ia' }), revision: null },
      ],
    });
    expect(r).toEqual({ ok: false, unidadesPendientes: ['u2'] });
  });

  it('una revisión sin estado validado no cuenta, ni una nota validada bajo el umbral', () => {
    const r = certificateEligibility({
      units,
      umbral: 70,
      practices: [
        { unitId: 'u1', attempt: attempt({ estado: 'en_revision' }), revision: review(95) },
        validated('u2', 60),
      ],
    });
    expect(r).toEqual({ ok: false, unidadesPendientes: ['u1', 'u2'] });
  });

  it('las opcionales no bloquean; una ruta sin obligatorias no certifica sin ninguna práctica validada', () => {
    expect(certificateEligibility({ units, umbral: 70, practices: [validated('u1', 70), validated('u2', 70)] }).ok).toBe(true);
    const optional = [{ unitId: 'u3', obligatoria: false }];
    expect(certificateEligibility({ units: optional, umbral: 70, practices: [] }).ok).toBe(false);
  });
});
