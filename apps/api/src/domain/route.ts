import type { Case, Lesson, LessonStatus, MyRouteResponse, Route, RouteStep, Unit, UnitStatus } from '@servigov/contracts';
import { certificateEligibility, unitAchieved, type UnitPractice } from './certificate';

export interface RouteUnitContent {
  unidad: Unit;
  orden: number;
  obligatoria: boolean;
  lecciones: Lesson[];
  casos: Case[];
}

export interface MyRouteInput {
  route: Route;
  units: readonly RouteUnitContent[];
  unidadesSaltadas: readonly string[];
  /** Lecciones (no práctica) que la persona terminó. */
  leccionesHechas: ReadonlySet<string>;
  practices: readonly UnitPractice[];
  /** Programa: unidades logradas según `unidadLograda` (quiz ≥ 80 % al primer intento). Sin él, la regla anterior. */
  logradas?: ReadonlySet<string>;
}

/** Caso de la lección de práctica: `contenido.caseId` o el primer caso de la unidad. */
export const practiceCaseId = (lesson: Lesson, casos: readonly Case[]): string | null => {
  const id = lesson.contenido['caseId'];
  return typeof id === 'string' ? id : (casos[0]?.id ?? null);
};

/**
 * Estado de la ruta de una persona (GET /me/route). Reglas:
 * - unidad «hecha» solo si su práctica fue validada por una persona con nota ≥ umbral
 *   (sin práctica en la unidad: cuando todas sus lecciones están hechas);
 * - una práctica enviada (en revisión) marca la lección como hecha y desbloquea la siguiente
 *   unidad, pero no suma avance;
 * - «saltada» solo para opcionales que el diagnóstico saltó; las obligatorias siempre se exigen;
 * - avance = unidades logradas / unidades no saltadas.
 */
export function buildMyRoute({ route, units, unidadesSaltadas, leccionesHechas, practices, logradas }: MyRouteInput): MyRouteResponse {
  const sent = (unitId: string) =>
    practices.some((p) => p.unitId === unitId && p.attempt.estado === 'en_revision');
  const lessonDone = (u: RouteUnitContent, l: Lesson) =>
    l.tipo === 'practica'
      ? unitAchieved(u.unidad.id, practices, route.umbral) || sent(u.unidad.id)
      : leccionesHechas.has(l.id);
  const achieved = (u: RouteUnitContent) => {
    if (logradas) return logradas.has(u.unidad.id);
    const hasPractice = u.lecciones.some((l) => l.tipo === 'practica');
    return hasPractice
      ? unitAchieved(u.unidad.id, practices, route.umbral)
      : u.lecciones.length > 0 && u.lecciones.every((l) => leccionesHechas.has(l.id));
  };

  let blocked = false;
  let siguientePaso: RouteStep | null = null;
  const unidades = units.map((u) => {
    let estado: UnitStatus;
    if (achieved(u)) estado = 'hecha';
    else if (!u.obligatoria && unidadesSaltadas.includes(u.unidad.id)) estado = 'saltada';
    else if (blocked) estado = 'bloqueada';
    else estado = 'ahora';

    let nextFound = false;
    const lecciones = u.lecciones.map((l) => {
      let le: LessonStatus;
      if (estado === 'hecha' || lessonDone(u, l)) le = 'hecha';
      else if (estado === 'ahora' && !nextFound) {
        le = 'ahora';
        nextFound = true;
        if (!siguientePaso) {
          siguientePaso =
            l.tipo === 'practica'
              ? { tipo: 'practica', id: practiceCaseId(l, u.casos) ?? l.id, titulo: l.titulo }
              : { tipo: 'leccion', id: l.id, titulo: l.titulo };
        }
      } else le = 'bloqueada';
      return { id: l.id, titulo: l.titulo, tipo: l.tipo, estado: le };
    });
    // Una unidad «ahora» con algo pendiente bloquea las siguientes.
    if (estado === 'ahora' && nextFound) blocked = true;
    return { unidad: u.unidad, orden: u.orden, obligatoria: u.obligatoria, estado, lecciones };
  });

  const counted = unidades.filter((u) => u.estado !== 'saltada');
  const avance = counted.length === 0 ? 0 : Math.round((100 * counted.filter((u) => u.estado === 'hecha').length) / counted.length);
  const puedeCertificar = certificateEligibility({
    units: units.map((u) => ({ unitId: u.unidad.id, obligatoria: u.obligatoria })),
    umbral: route.umbral,
    practices,
  }).ok;
  if (!siguientePaso && puedeCertificar) siguientePaso = { tipo: 'certificado', id: route.id, titulo: 'Certificado' };

  return { ruta: route, unidades, avance, siguientePaso, puedeCertificar };
}
