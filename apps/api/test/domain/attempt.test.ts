import { describe, expect, it } from 'vitest';
import { IllegalTransitionError, nextState } from '../../src/domain/attempt';

describe('estados del intento', () => {
  it('camino legal: en_curso → propuesta_ia → en_revision → validado → certificado_emitido', () => {
    expect(nextState('en_curso', 'propuesta_ia')).toBe('propuesta_ia');
    expect(nextState('propuesta_ia', 'en_revision')).toBe('en_revision');
    expect(nextState('en_revision', 'validado')).toBe('validado');
    expect(nextState('validado', 'certificado_emitido')).toBe('certificado_emitido');
  });

  it('ninguna transición salta la revisión humana ni vuelve atrás', () => {
    expect(() => nextState('en_curso', 'validado')).toThrow(IllegalTransitionError);
    expect(() => nextState('propuesta_ia', 'validado')).toThrow(IllegalTransitionError);
    expect(() => nextState('en_curso', 'en_revision')).toThrow(IllegalTransitionError);
    expect(() => nextState('validado', 'en_curso')).toThrow(IllegalTransitionError);
    expect(() => nextState('certificado_emitido', 'validado')).toThrow(/certificado_emitido → validado/);
  });
});
