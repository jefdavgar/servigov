import { DOMINIO_UMBRAL, SKILLS, XP_NIVELES, type GeneralLevel, type Lesson, type Skill, type SkillProgress } from '@servigov/contracts';
import { unitAchieved, type UnitPractice } from './certificate';
import { questions } from './lesson';

/*
 * Ruta por 3 habilidades (specs §Programa 2). Dominio = unidades logradas del nivel / unidades
 * del nivel. Al llegar a 80 % se sube de nivel y lo que faltaba de ese nivel deja de recomendarse
 * (solo vuelve como repaso). XP y niveles miden práctica: nunca son la nota.
 */

/** % mínimo del quiz (al primer intento) para lograr una unidad sin práctica. */
export const QUIZ_UMBRAL = 80;

export interface UnidadParaLograr {
  unitId: string;
  lecciones: readonly Lesson[];
}

export interface ContextoLogro {
  practices: readonly UnitPractice[];
  umbral: number;
  leccionesHechas: ReadonlySet<string>;
  /** lessonId del quiz → % al primer intento. */
  quizPct: ReadonlyMap<string, number>;
}

/**
 * Unidad lograda = práctica validada por una persona ≥ umbral; si la unidad no tiene práctica,
 * sus quiz completos con ≥ 80 % al primer intento; sin práctica ni quiz, todas sus lecciones hechas.
 */
export function unidadLograda(u: UnidadParaLograr, ctx: ContextoLogro): boolean {
  if (u.lecciones.some((l) => l.tipo === 'practica')) return unitAchieved(u.unitId, ctx.practices, ctx.umbral);
  const quizzes = u.lecciones.filter((l) => l.tipo === 'quiz' && questions(l).length > 0);
  if (quizzes.length > 0) return quizzes.every((q) => ctx.leccionesHechas.has(q.id) && (ctx.quizPct.get(q.id) ?? 0) >= QUIZ_UMBRAL);
  return u.lecciones.length > 0 && u.lecciones.every((l) => ctx.leccionesHechas.has(l.id));
}

export interface UnidadHabilidad {
  unitId: string;
  habilidad: Skill;
  nivel: number;
  obligatoria?: boolean;
}

export interface ProgresoHabilidades {
  /** Siempre las 3, en el orden de `SKILLS`. */
  habilidades: SkillProgress[];
  /** Niveles a los que ya se subió (para emitir `nivel_subido` una vez por nivel). */
  nivelesAlcanzados: { habilidad: Skill; nivel: number }[];
  /** No logradas de un nivel ya dominado: dejan de recomendarse. */
  unidadesDominadas: string[];
}

export function progresoHabilidades(unidades: readonly UnidadHabilidad[], logradas: ReadonlySet<string>): ProgresoHabilidades {
  const nivelesAlcanzados: ProgresoHabilidades['nivelesAlcanzados'] = [];
  const unidadesDominadas: string[] = [];
  const habilidades = SKILLS.map((habilidad): SkillProgress => {
    const propias = unidades.filter((u) => u.habilidad === habilidad);
    const niveles = [...new Set(propias.map((u) => u.nivel))].sort((a, b) => a - b);
    if (niveles.length === 0) return { habilidad, nivel: 1, dominio: 0, unidadesNivel: 0, unidadesLogradas: 0, completa: false };
    const stats = niveles.map((nivel) => {
      const del = propias.filter((u) => u.nivel === nivel);
      const ok = del.filter((u) => logradas.has(u.unitId)).length;
      return { nivel, del, total: del.length, ok, dominado: ok * 100 >= DOMINIO_UMBRAL * del.length };
    });
    stats.forEach((s, i) => {
      if (!s.dominado) return;
      unidadesDominadas.push(...s.del.filter((u) => !logradas.has(u.unitId)).map((u) => u.unitId));
      const siguiente = stats[i + 1];
      if (siguiente) nivelesAlcanzados.push({ habilidad, nivel: siguiente.nivel });
    });
    const actual = stats.find((s) => !s.dominado) ?? stats.at(-1)!;
    return {
      habilidad,
      nivel: actual.nivel,
      dominio: Math.floor((100 * actual.ok) / actual.total),
      unidadesNivel: actual.total,
      unidadesLogradas: actual.ok,
      completa: stats.every((s) => s.dominado),
    };
  });
  return { habilidades, nivelesAlcanzados, unidadesDominadas };
}

/** Nivel general por XP (`XP_NIVELES` = XP mínima de cada nivel). */
export function nivelGeneral(xp: number): GeneralLevel {
  const nivel = XP_NIVELES.filter((min) => xp >= min).length;
  return { nivel, xpNivel: XP_NIVELES[nivel - 1]!, xpSiguiente: XP_NIVELES[nivel] ?? null };
}
