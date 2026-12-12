/** Entre dos avisos de revisiones pendientes a la misma mentora. */
export const PENDING_NOTICE_GAP_MS = 60 * 60 * 1000;

export const shouldSendPendingNotice = (s: { pendientes: number; ultimoAviso: Date | null; now: Date }): boolean =>
  s.pendientes > 0 && (!s.ultimoAviso || s.now.getTime() - s.ultimoAviso.getTime() >= PENDING_NOTICE_GAP_MS);

/** La mentora asignada (si es de la entidad); si no, todas las mentoras de la entidad. */
export const pendingNoticeTargets = (servidor: { mentorId: string | null }, mentoras: readonly { id: string }[]): string[] =>
  servidor.mentorId && mentoras.some((m) => m.id === servidor.mentorId) ? [servidor.mentorId] : mentoras.map((m) => m.id);
