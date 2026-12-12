import { Case, Channel, CRITERIA, CriterionId } from '@servigov/contracts';
import { z } from 'zod';
import rubricaJson from '../../../content/rubrica.json' with { type: 'json' };
import diag01 from '../../../content/casos/diagnostico-01.json' with { type: 'json' };
import diag02 from '../../../content/casos/diagnostico-02.json' with { type: 'json' };
import diag03 from '../../../content/casos/diagnostico-03.json' with { type: 'json' };
import prac01 from '../../../content/casos/practica-01.json' with { type: 'json' };
import prac02 from '../../../content/casos/practica-02.json' with { type: 'json' };
import prac03 from '../../../content/casos/practica-03.json' with { type: 'json' };
import prac04 from '../../../content/casos/practica-04.json' with { type: 'json' };

/*
 * Contenido de `content/` validado con zod al cargar. Un JSON mal formado lanza al
 * importar el paquete (y rompe las pruebas), nunca a mitad de una práctica.
 */

const LevelId = z.enum(['inicial', 'en_desarrollo', 'competente', 'destacado']);

export const Rubric = z
  .strictObject({
    version: z.string().min(1),
    nombre: z.string().min(1),
    escala: z.strictObject({ min: z.literal(0), max: z.literal(100) }),
    niveles: z
      .array(
        z.strictObject({
          id: LevelId,
          nombre: z.string().min(1),
          min: z.number().int().min(0).max(100),
          max: z.number().int().min(0).max(100),
        }),
      )
      .length(LevelId.options.length),
    criterios: z
      .array(
        z.strictObject({
          id: CriterionId,
          nombre: z.string().min(1),
          peso: z.number().positive().max(1),
          pregunta: z.string().min(1),
          descriptores: z.strictObject({
            inicial: z.string().min(1),
            en_desarrollo: z.string().min(1),
            competente: z.string().min(1),
            destacado: z.string().min(1),
          }),
        }),
      )
      .length(CRITERIA.length),
  })
  .superRefine((r, ctx) => {
    const ids = new Set(r.criterios.map((c) => c.id));
    for (const id of CRITERIA) {
      if (!ids.has(id)) ctx.addIssue({ code: 'custom', message: `Falta el criterio ${id}`, path: ['criterios'] });
    }
    const pesos = r.criterios.reduce((s, c) => s + c.peso, 0);
    if (Math.abs(pesos - 1) > 1e-6) {
      ctx.addIssue({ code: 'custom', message: `Los pesos suman ${pesos}, no 1`, path: ['criterios'] });
    }
    // Niveles contiguos de 0 a 100.
    let esperado = 0;
    for (const [i, n] of r.niveles.entries()) {
      if (n.min !== esperado || n.max < n.min) {
        ctx.addIssue({ code: 'custom', message: 'Niveles no contiguos', path: ['niveles', i] });
      }
      esperado = n.max + 1;
    }
    if (esperado !== 101) ctx.addIssue({ code: 'custom', message: 'Los niveles no llegan a 100', path: ['niveles'] });
  });
export type Rubric = z.infer<typeof Rubric>;

export const CaseKind = z.enum(['diagnostico', 'practica']);
export type CaseKind = z.infer<typeof CaseKind>;

export const ScriptLine = z.strictObject({
  texto: z.string().trim().min(1),
  emocion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});
export type ScriptLine = z.infer<typeof ScriptLine>;

/** Un caso de `content/casos`: los campos de `Case` más lo que usan el ciudadano y el evaluador. */
export const CaseContent = z.strictObject({
  ...Case.shape,
  tipo: CaseKind,
  canal: Channel,
  datosCorrectos: z.array(z.string().trim().min(1)).min(1),
  guion: z.array(ScriptLine).min(1),
  cierre: z.string().trim().min(1),
});
export type CaseContent = z.infer<typeof CaseContent>;

export const RUBRICA: Rubric = Rubric.parse(rubricaJson);

export const CASOS: readonly CaseContent[] = Object.freeze(
  [diag01, diag02, diag03, prac01, prac02, prac03, prac04].map((c) => CaseContent.parse(c)),
);

{
  const ids = CASOS.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw new Error('content/casos: ids de caso repetidos');
}

export const getCaseContent = (id: string): CaseContent | undefined => CASOS.find((c) => c.id === id);

/** Proyección a la forma `Case` de los contratos (lo que guarda la base de datos). */
export const toCase = (c: CaseContent): Case => ({
  id: c.id,
  unitId: c.unitId,
  titulo: c.titulo,
  personaSimulada: c.personaSimulada,
  situacion: c.situacion,
  objetivo: c.objetivo,
  vozId: c.vozId,
});

/** Nombre ficticio del ciudadano: lo que va antes de la primera coma de `personaSimulada`. */
export const citizenName = (caso: Pick<Case, 'personaSimulada'>): string =>
  caso.personaSimulada.split(',')[0]?.trim() || 'Ciudadano';
