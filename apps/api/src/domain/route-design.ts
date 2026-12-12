import { z } from 'zod';
import { AdminRouteUpdateRequest } from '@servigov/contracts';

/*
 * Diseñador de rutas (D14). La forma viene del contrato (umbral = Score: entero de 0 a 100).
 * Encima, las reglas de la ruta: las unidades son exactamente las de la ruta (sin repetidas,
 * sin ajenas y sin faltantes: agregar o quitar unidades no es de esta pantalla) y al menos una
 * es obligatoria. Cada regla lleva su código estable en `params.code`.
 */

export type RouteRuleCode = 'unidades_repetidas' | 'unidad_ajena' | 'unidades_incompletas' | 'sin_obligatorias';

export function routeUpdateSchema(routeUnitIds: readonly string[]) {
  return AdminRouteUpdateRequest.superRefine((body, ctx) => {
    if (!body.unidades) return;
    const ids = body.unidades.map((u) => u.unitId);
    const rule = (code: RouteRuleCode, message: string, unidades?: string[]) =>
      ctx.addIssue({ code: 'custom', path: ['unidades'], message, params: { code, ...(unidades ? { unidades } : {}) } });

    const repetidas = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
    if (repetidas.length) rule('unidades_repetidas', 'Cada unidad va una sola vez', repetidas);
    const ajenas = [...new Set(ids.filter((id) => !routeUnitIds.includes(id)))];
    if (ajenas.length) rule('unidad_ajena', 'Esas unidades no son de la ruta', ajenas);
    const faltan = routeUnitIds.filter((id) => !ids.includes(id));
    if (faltan.length) rule('unidades_incompletas', 'Faltan unidades de la ruta', faltan);
    if (!body.unidades.some((u) => u.obligatoria)) rule('sin_obligatorias', 'La ruta necesita al menos una unidad obligatoria');
  });
}

/** Error de la validación → `{ code, message, details }` para la respuesta 400. */
export function routeRuleError(error: z.ZodError): { code: string; message: string; details: unknown } {
  for (const issue of error.issues) {
    if (issue.code !== 'custom') continue;
    const { code, unidades } = (issue.params ?? {}) as { code?: string; unidades?: string[] };
    if (code) return { code, message: issue.message, details: unidades ? { unidades } : undefined };
  }
  return { code: 'datos_invalidos', message: 'Revisa los datos enviados', details: z.flattenError(error) };
}

/** Orden pedido (estable ante empates) → 1..n, como lo guarda la semilla. */
export const normalizeRouteUnits = <T extends { orden: number }>(unidades: readonly T[]): T[] =>
  unidades
    .map((u, i) => ({ u, i }))
    .toSorted((a, b) => a.u.orden - b.u.orden || a.i - b.i)
    .map(({ u }, i) => ({ ...u, orden: i + 1 }));
