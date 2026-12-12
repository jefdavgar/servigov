import type { AccessState, AiFlag, Channel, CriterionId, LessonType, Mode, ReviewPriorityReason } from '@servigov/contracts';

/** Textos de la interfaz para los valores del contrato. */
export const CRITERION_LABEL: Record<CriterionId, string> = {
  empatia: 'Empatía',
  claridad: 'Claridad',
  informacion_correcta: 'Información correcta',
  cierre: 'Cierre',
};

export const CHANNEL_LABEL: Record<Channel, string> = {
  presencial: 'Presencial',
  telefonico: 'Telefónica',
  virtual: 'Virtual',
};

export const MODE_LABEL: Record<Mode, string> = { voz: 'Práctica por voz', chat: 'Práctica por chat' };

export const LESSON_LABEL: Record<LessonType, string> = {
  video: 'Video',
  clase: 'Clase con Sofía',
  quiz: 'Preguntas',
  practica: 'Práctica',
};

export const ACCESS_LABEL: Record<AccessState, string> = {
  activo: 'Activo',
  por_activar: 'Por activar',
  vencido: 'Invitación vencida',
};

/** Por qué un intento está en la bandeja (D15 «Por qué está aquí»). */
export const PRIORITY_LABEL: Record<ReviewPriorityReason, string> = {
  baja_confianza: 'La IA tiene baja confianza en su propuesta',
  posible_info_incorrecta: 'Pudo dar información que no está en el trámite',
  diferencia_con_previos: 'Cambió mucho frente a sus prácticas anteriores',
  solicitud_certificado: 'Pide certificado: requiere firma humana',
};

export const FLAG_LABEL: Record<AiFlag, string> = {
  posible_info_incorrecta: 'Posible información incorrecta',
  baja_confianza: 'Baja confianza',
  transcripcion_incompleta: 'Conversación incompleta',
  fuera_de_tema: 'Fuera de tema',
  intento_manipulacion: 'Intentó dictarle la nota a la IA',
  evaluacion_invalida: 'La IA no pudo proponer una nota',
};

/** «Hoy», «Ayer», «Hace 3 días» o la fecha corta. */
export function relativeDay(iso: string | null, now = new Date()): string {
  if (!iso) return 'Pendiente';
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  if (diff < 7) return `Hace ${diff} días`;
  return d.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

/** «Hoy, 9:42» / «Ayer, 17:25». */
export function dayAndTime(iso: string, now = new Date()): string {
  const time = new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit', hour12: false });
  return `${relativeDay(iso, now)}, ${time}`;
}

export const firstName = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;

/** «Laura Méndez» → «Laura M.» (como en la bandeja y la tabla del prototipo). */
export const shortName = (nombre: string) => {
  const [a = '', b] = nombre.trim().split(/\s+/);
  return b ? `${a} ${b[0]}.` : a;
};
