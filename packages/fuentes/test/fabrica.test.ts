import { describe, expect, it } from 'vitest';
import { createFuentes, FuentesCroma, FuentesGuardadas, resolverModoFuentes } from '../src';

describe('createFuentes', () => {
  it('elige la variante por FUENTES_MODO o por CROMA_API_KEY; vacío = no definido', () => {
    expect(resolverModoFuentes({})).toBe('guardada');
    expect(resolverModoFuentes({ CROMA_API_KEY: '', FUENTES_MODO: '' })).toBe('guardada');
    expect(resolverModoFuentes({ CROMA_API_KEY: 'croma_test_x' })).toBe('real');
    expect(resolverModoFuentes({ CROMA_API_KEY: 'croma_test_x', FUENTES_MODO: 'guardada' })).toBe('guardada');
    expect(() => resolverModoFuentes({ FUENTES_MODO: 'otro' })).toThrow();
  });

  it('crea la variante correspondiente', () => {
    expect(createFuentes({ env: {} })).toBeInstanceOf(FuentesGuardadas);
    const real = createFuentes({ env: { CROMA_API_KEY: 'k' }, deps: { onSaldo: () => {} } });
    expect(real).toBeInstanceOf(FuentesCroma);
    expect(real.modo).toBe('real');
  });

  it('real sin llave falla al arrancar, no en la primera llamada', () => {
    expect(() => createFuentes({ env: { FUENTES_MODO: 'real' } })).toThrow(/CROMA_API_KEY/);
  });
});
