import { ActivityFields, type ActivityProposer, type ActivityProposerInput, type Skill } from '@servigov/contracts';

/*
 * Propuesta de actividad simulada: determinista y sin red. Elige la habilidad por palabras
 * de la idea (si el enlace no la dio) y arma pasos genéricos que el enlace luego edita.
 */

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const TECNICA = /\b(tramite|sistema|ficha|plataforma|requisito|norma|portal)/;
const ESTRATEGICA = /\b(meta|plan|indicador|mejora|proceso|turno|fila)/;

const skillFor = (idea: string): Skill => {
  const t = norm(idea);
  if (TECNICA.test(t)) return 'tecnica';
  if (ESTRATEGICA.test(t)) return 'estrategica';
  return 'socioemocional';
};

const OBJETIVO: Record<Skill, string> = {
  tecnica: 'Repasar en equipo cómo explicar un trámite con pasos claros y la información correcta.',
  socioemocional: 'Bajar la tensión del equipo y practicar cómo escuchar y calmar a una persona molesta.',
  estrategica: 'Encontrar en equipo una mejora pequeña para que la atención sea más ágil.',
};

const recortar = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

export class MockActivityProposer implements ActivityProposer {
  async propose(input: ActivityProposerInput): Promise<ActivityFields> {
    const idea = input.idea.trim();
    const habilidad = input.habilidad ?? skillFor(idea);
    return ActivityFields.parse({
      titulo: recortar(idea.charAt(0).toUpperCase() + idea.slice(1), 80),
      objetivo: OBJETIVO[habilidad],
      habilidad,
      duracionMin: input.duracionMin ?? 30,
      fecha: input.fecha ?? null,
      lugar: input.lugar ?? null,
      pasos: ['Bienvenida y propósito de la actividad (5 minutos)', 'Ejercicio en parejas con una situación real del punto', 'Cierre: cada persona dice qué se lleva para su puesto'],
      materiales: [],
      comoSeMide: 'Asistencia y una pregunta al cerrar: ¿te sirvió? (1 a 5).',
    });
  }
}
