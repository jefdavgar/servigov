import type { ActivityFields, ActivityProposalRequest, ActivityState, Role } from '@servigov/contracts';

/*
 * Reglas de las actividades propias por entidad (specs §Programa punto 4). Puras: la ruta
 * traduce cada código a su estado HTTP.
 * Estados: borrador → en_revision → aprobada | rechazada (las dos últimas son finales).
 * La IA propone, el autor edita, y aprueba una persona de contenido o del programa distinta al autor.
 */

/** Marca de los campos que el enlace debe llenar cuando la IA no armó el borrador. */
export const PENDIENTE = 'Por completar';

export const ACTIVITY_REVIEWERS: readonly Role[] = ['contenido', 'admin'];

export type ActivityRuleCode = 'solo_autor' | 'no_editable' | 'campos_por_completar' | 'sin_permiso' | 'mismo_autor' | 'no_revisable' | 'no_encontrada';

interface ActivityLike extends ActivityFields {
  autor: { id: string };
  estado: ActivityState;
  entityId: string;
}

/** Solo el autor y solo mientras está en borrador. */
export function editCheck(a: ActivityLike, userId: string): ActivityRuleCode | null {
  if (a.autor.id !== userId) return 'solo_autor';
  if (a.estado !== 'borrador') return 'no_editable';
  return null;
}

/** Campos que siguen con la marca «por completar». */
export function pendingFields(c: ActivityFields): (keyof ActivityFields)[] {
  const out: (keyof ActivityFields)[] = [];
  if (c.titulo === PENDIENTE) out.push('titulo');
  if (c.objetivo === PENDIENTE) out.push('objetivo');
  if (c.comoSeMide === PENDIENTE) out.push('comoSeMide');
  if (c.pasos.includes(PENDIENTE)) out.push('pasos');
  if (c.materiales.includes(PENDIENTE)) out.push('materiales');
  return out;
}

export function submitCheck(a: ActivityLike, userId: string): ActivityRuleCode | null {
  return editCheck(a, userId) ?? (pendingFields(a).length > 0 ? 'campos_por_completar' : null);
}

/** Cuatro ojos: contenido o admin, nunca el autor, solo lo que está en revisión. */
export function reviewCheck(a: ActivityLike, reviewer: { id: string; rol: Role }): ActivityRuleCode | null {
  if (!ACTIVITY_REVIEWERS.includes(reviewer.rol)) return 'sin_permiso';
  if (a.autor.id === reviewer.id) return 'mismo_autor';
  if (a.estado !== 'en_revision') return 'no_revisable';
  return null;
}

/** Los servidores solo ven (y marcan) actividades aprobadas de su entidad; lo demás no existe para ellos. */
export function attendCheck(a: ActivityLike, user: { entityId: string }): ActivityRuleCode | null {
  return a.entityId === user.entityId && a.estado === 'aprobada' ? null : 'no_encontrada';
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Borrador a mano cuando la IA falla: lo que dio el enlace y el resto «por completar». */
export function manualDraft(req: ActivityProposalRequest): ActivityFields {
  const idea = req.idea.trim();
  return {
    titulo: capital(idea.length <= 120 ? idea : `${idea.slice(0, 119).trimEnd()}…`),
    objetivo: PENDIENTE,
    habilidad: req.habilidad ?? 'socioemocional',
    duracionMin: req.duracionMin ?? 30,
    fecha: req.fecha ?? null,
    lugar: req.lugar ?? null,
    pasos: [PENDIENTE],
    materiales: [],
    comoSeMide: PENDIENTE,
  };
}
