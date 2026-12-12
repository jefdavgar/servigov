import type { User } from '@servigov/contracts';
import { pendingNoticeTargets, shouldSendPendingNotice } from '../domain/notify';
import type { AppDeps } from '../deps';
import { emitEvent, type Log } from './eventos';
import { pendingReviewsMail } from './mailer';

export const PENDING_NOTICE_EVENT = 'aviso_revisiones_pendientes';

/**
 * «Tienes N revisiones pendientes»: tras cada práctica enviada, a la mentora del servidor (o a
 * las de la entidad), como mucho uno por hora. Best effort: nunca tumba la petición.
 */
export async function notifyPendingReviews(deps: AppDeps, log: Log, servidor: User, appUrl: string): Promise<void> {
  try {
    const pendientes = (await deps.repos.reviewRows(servidor.entityId, ['en_revision'])).length;
    const mentoras = await deps.repos.listUsers(servidor.entityId, { rol: 'mentora' });
    const now = deps.now();
    for (const id of pendingNoticeTargets(servidor, mentoras)) {
      const ultimoAviso = await deps.repos.lastEventAt(id, PENDING_NOTICE_EVENT);
      if (!shouldSendPendingNotice({ pendientes, ultimoAviso, now })) continue;
      const m = mentoras.find((x) => x.id === id)!;
      const enviado = await deps.mailer.send(pendingReviewsMail(m.email, m.nombre, pendientes, appUrl));
      if (enviado) await emitEvent(deps, log, { userId: id, entityId: servidor.entityId, tipo: PENDING_NOTICE_EVENT, payload: { pendientes } });
    }
  } catch (err) {
    log.warn({ err }, 'No salió el aviso de revisiones pendientes');
  }
}
