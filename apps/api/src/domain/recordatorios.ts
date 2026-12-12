import { HORARIO_FIN, HORARIO_INICIO, type ReminderPrefs } from '@servigov/contracts';
import { diaSemana, esDiaHabil, fechaBogota, finDiaBogota, horaBogota } from './calendario';

/*
 * Recordatorios de repaso (specs §Programa 1): solo en el horario de atención 07:00–16:30 de
 * Bogotá, solo los días que eligió la persona (nunca domingo ni festivo), desde su hora elegida,
 * y una sola vez por repaso. Regla pura: quien la llama envía y marca `recordadoEn`.
 */

export interface RepasoParaRecordar {
  id: string;
  venceEn: Date;
  hechoEn: Date | null;
  recordadoEn: Date | null;
}

export interface PersonaRecordatorio {
  userId: string;
  prefs: ReminderPrefs;
  repasos: readonly RepasoParaRecordar[];
}

export interface Recordatorio {
  userId: string;
  canal: ReminderPrefs['canal'];
  repasoIds: string[];
}

export function recordatoriosPendientes(ahora: Date, personas: readonly PersonaRecordatorio[], festivos: ReadonlySet<string>): Recordatorio[] {
  const hoy = fechaBogota(ahora);
  const hora = horaBogota(ahora);
  if (!esDiaHabil(hoy, festivos) || hora < HORARIO_INICIO || hora > HORARIO_FIN) return [];
  const dia = diaSemana(hoy);
  const limite = finDiaBogota(hoy);
  return personas.flatMap((p) => {
    if (!p.prefs.activo || !p.prefs.dias.includes(dia) || hora < p.prefs.hora) return [];
    const repasoIds = p.repasos.filter((r) => !r.hechoEn && !r.recordadoEn && r.venceEn < limite).map((r) => r.id);
    return repasoIds.length ? [{ userId: p.userId, canal: p.prefs.canal, repasoIds }] : [];
  });
}
