import { describe, expect, it } from 'vitest';
import { PENDING_NOTICE_GAP_MS, pendingNoticeTargets, shouldSendPendingNotice } from '../../src/domain/notify';
import { NOW } from './fixtures';

describe('aviso «tienes N revisiones pendientes»', () => {
  it('a lo sumo un aviso por mentora cada hora, y solo con pendientes', () => {
    expect(shouldSendPendingNotice({ pendientes: 0, ultimoAviso: null, now: NOW })).toBe(false);
    expect(shouldSendPendingNotice({ pendientes: 2, ultimoAviso: null, now: NOW })).toBe(true);
    expect(shouldSendPendingNotice({ pendientes: 2, ultimoAviso: new Date(NOW.getTime() - PENDING_NOTICE_GAP_MS + 1), now: NOW })).toBe(false);
    expect(shouldSendPendingNotice({ pendientes: 2, ultimoAviso: new Date(NOW.getTime() - PENDING_NOTICE_GAP_MS), now: NOW })).toBe(true);
  });

  it('va a la mentora del servidor; si no tiene, a las mentoras de la entidad', () => {
    const mentoras = [{ id: 'm1' }, { id: 'm2' }];
    expect(pendingNoticeTargets({ mentorId: 'm2' }, mentoras)).toEqual(['m2']);
    expect(pendingNoticeTargets({ mentorId: null }, mentoras)).toEqual(['m1', 'm2']);
    expect(pendingNoticeTargets({ mentorId: 'otra' }, mentoras)).toEqual(['m1', 'm2']);
  });
});
