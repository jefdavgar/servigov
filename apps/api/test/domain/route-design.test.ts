import { describe, expect, it } from 'vitest';
import { normalizeRouteUnits, routeRuleError, routeUpdateSchema } from '../../src/domain/route-design';

const ROUTE = ['u1', 'u2', 'u3'];
const unit = (unitId: string, orden: number, obligatoria = true) => ({ unitId, orden, obligatoria });
const fail = (body: unknown) => {
  const r = routeUpdateSchema(ROUTE).safeParse(body);
  if (r.success) throw new Error('debía fallar');
  return routeRuleError(r.error);
};

describe('diseño de ruta (D14)', () => {
  it('acepta el mismo conjunto de unidades en otro orden y un umbral de 0 a 100', () => {
    for (const umbral of [0, 70, 100]) {
      expect(routeUpdateSchema(ROUTE).safeParse({ umbral, unidades: [unit('u3', 0), unit('u1', 1, false), unit('u2', 2)] }).success).toBe(true);
    }
    expect(routeUpdateSchema(ROUTE).safeParse({}).success).toBe(true);
  });

  it('el umbral va de 0 a 100 y es entero', () => {
    for (const umbral of [-1, 101, 70.5, '70']) expect(fail({ umbral })).toMatchObject({ code: 'datos_invalidos' });
  });

  it('rechaza unidades repetidas, ajenas a la ruta, faltantes o sin obligatorias', () => {
    expect(fail({ unidades: [unit('u1', 0), unit('u1', 1), unit('u2', 2), unit('u3', 3)] })).toMatchObject({
      code: 'unidades_repetidas',
      details: { unidades: ['u1'] },
    });
    expect(fail({ unidades: [unit('u1', 0), unit('u2', 1), unit('u3', 2), unit('otra', 3)] })).toMatchObject({
      code: 'unidad_ajena',
      details: { unidades: ['otra'] },
    });
    expect(fail({ unidades: [unit('u1', 0), unit('u2', 1)] })).toMatchObject({ code: 'unidades_incompletas', details: { unidades: ['u3'] } });
    expect(fail({ unidades: [unit('u1', 0, false), unit('u2', 1, false), unit('u3', 2, false)] })).toMatchObject({ code: 'sin_obligatorias' });
  });

  it('normaliza el orden a 1..n respetando el orden pedido', () => {
    expect(normalizeRouteUnits([unit('u2', 5), unit('u1', 9, false), unit('u3', 0)])).toEqual([
      unit('u3', 1),
      unit('u2', 2),
      unit('u1', 3, false),
    ]);
  });
});
