import { describe, expect, it } from 'vitest';
import { certificateCode, certificateEligibility, certifiedUnits, lastValidator, normalizeCode, notReadyReason } from '../../src/domain/certificate';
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

describe('certificado: unidades, código y razón', () => {
  const v = (unitId: string, id: string, total: number, mentorId: string, revisadoEn: string) => ({
    unitId,
    attempt: attempt({ id, estado: 'validado' }),
    revision: review(total, { attemptId: id, mentorId, revisadoEn }),
  });

  it('por cada unidad lograda: el último intento validado ≥ umbral y quién lo validó', () => {
    const out = certifiedUnits({
      units,
      umbral: 70,
      practices: [
        v('u1', 'a1', 80, 'm1', '2026-12-01T00:00:00.000Z'),
        v('u1', 'a2', 90, 'm2', '2026-12-03T00:00:00.000Z'),
        v('u2', 'a3', 75, 'm1', '2026-12-02T00:00:00.000Z'),
        v('u3', 'a4', 50, 'm1', '2026-12-02T00:00:00.000Z'),
        { unitId: 'u3', attempt: attempt({ id: 'a5', estado: 'en_revision' }), revision: null },
      ],
    });
    expect(out).toEqual([
      { unitId: 'u1', attemptId: 'a2', mentorId: 'm2', validadoEn: '2026-12-03T00:00:00.000Z' },
      { unitId: 'u2', attemptId: 'a3', mentorId: 'm1', validadoEn: '2026-12-02T00:00:00.000Z' },
    ]);
    expect(lastValidator(out)).toBe('m2');
  });

  it('código verificable: SG-XXXX-XXXX sin letras confundibles', () => {
    let i = 0;
    const code = certificateCode(() => i++);
    expect(code).toMatch(/^SG-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(normalizeCode(' sg-abcd-efgh ')).toBe('SG-ABCD-EFGH');
  });

  it('razón del 409', () => {
    expect(notReadyReason({ ok: false, unidadesPendientes: ['u2'] })).toBe('faltan_unidades_validadas');
    expect(notReadyReason({ ok: false, unidadesPendientes: [] })).toBe('sin_unidades_logradas');
  });
});
