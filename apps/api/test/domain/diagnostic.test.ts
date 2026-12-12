import { describe, expect, it } from 'vitest';
import { advanceDiagnostic, appliedSkips, diagnosticProfile, MAX_TURNS_PER_CASE, routeReviewState } from '../../src/domain/diagnostic';

const scores = (e: number, c: number, i: number, ci: number) => [
  { criterio: 'empatia' as const, puntaje: e },
  { criterio: 'claridad' as const, puntaje: c },
  { criterio: 'informacion_correcta' as const, puntaje: i },
  { criterio: 'cierre' as const, puntaje: ci },
];

describe('diagnóstico: perfil sin notas', () => {
  it('promedia por criterio entre casos: fortalezas ≥ 75 (mejor primero), focos < 70 (más débil primero)', () => {
    expect(diagnosticProfile([scores(90, 72, 50, 80), scores(80, 70, 60, 50)])).toEqual({
      fortalezas: ['empatía'],
      focos: ['información correcta', 'cierre'],
    });
  });
  it('sin evaluaciones válidas no inventa nada', () => {
    expect(diagnosticProfile([])).toEqual({ fortalezas: [], focos: [] });
  });
});

describe('diagnóstico: avance por casos', () => {
  it('sigue en el caso mientras el ciudadano no cierre; al cerrar pasa al siguiente; al último, listo', () => {
    expect(advanceDiagnostic({ caso: 0, total: 3, terminado: false, turnosServidor: 1 })).toEqual({ caso: 0, cambioDeCaso: false, listo: false });
    expect(advanceDiagnostic({ caso: 0, total: 3, terminado: true, turnosServidor: 2 })).toEqual({ caso: 1, cambioDeCaso: true, listo: false });
    expect(advanceDiagnostic({ caso: 2, total: 3, terminado: true, turnosServidor: 2 })).toEqual({ caso: 2, cambioDeCaso: false, listo: true });
  });
  it('un caso que no cierra se corta en el tope de turnos', () => {
    expect(advanceDiagnostic({ caso: 1, total: 3, terminado: false, turnosServidor: MAX_TURNS_PER_CASE })).toEqual({ caso: 2, cambioDeCaso: true, listo: false });
  });
});

describe('ruta del diagnóstico', () => {
  const units = [
    { unitId: 'u1', obligatoria: true },
    { unitId: 'u2', obligatoria: false },
    { unitId: 'u3', obligatoria: false },
  ];
  it('solo se saltan opcionales que Jev propuso saltar; lo dudoso y las obligatorias se quedan', () => {
    expect(appliedSkips(units, ['u1', 'u2', 'otra'])).toEqual(['u2']);
  });
  it('confirmada si la persona deja lo sugerido; ajustada si cambia', () => {
    expect(routeReviewState(['u2'], ['u2'])).toBe('confirmada');
    expect(routeReviewState(['u2', 'u3'], ['u3', 'u2'])).toBe('confirmada');
    expect(routeReviewState(['u2'], [])).toBe('ajustada');
  });
});
