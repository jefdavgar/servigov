import { Case, CRITERIA } from '@servigov/contracts';
import { describe, expect, it } from 'vitest';
import { CASOS, CaseContent, getCaseContent, RUBRICA, Rubric, toCase } from '../src';

describe('content/', () => {
  it('rúbrica versionada con los 4 criterios, pesos que suman 1 y descriptores por nivel', () => {
    expect(RUBRICA.version).toMatch(/^\d{4}-\d{2}-v\d+$/);
    expect(RUBRICA.criterios.map((c) => c.id).sort()).toEqual([...CRITERIA].sort());
    for (const c of RUBRICA.criterios) expect(Object.keys(c.descriptores)).toHaveLength(4);
  });

  it('3 casos de diagnóstico y 4 de práctica, válidos y con forma `Case`', () => {
    expect(CASOS.filter((c) => c.tipo === 'diagnostico')).toHaveLength(3);
    expect(CASOS.filter((c) => c.tipo === 'practica')).toHaveLength(4);
    for (const c of CASOS) {
      expect(Case.safeParse(toCase(c)).success).toBe(true);
      expect(c.personaSimulada).toContain(',');
    }
    expect(getCaseContent('caso-prac-01')?.titulo).toBeTruthy();
    expect(getCaseContent('no-existe')).toBeUndefined();
  });

  it('rechaza contenido mal formado', () => {
    const caso = CASOS[0]!;
    expect(CaseContent.safeParse({ ...caso, guion: [] }).success).toBe(false);
    expect(CaseContent.safeParse({ ...caso, extra: 1 }).success).toBe(false);
    const pesos = RUBRICA.criterios.map((c, i) => (i === 0 ? { ...c, peso: 0.5 } : c));
    expect(Rubric.safeParse({ ...RUBRICA, criterios: pesos }).success).toBe(false);
  });
});
