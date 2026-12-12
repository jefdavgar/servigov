import type { ReportCaseDrafter, ReportTriager } from '@servigov/contracts';
import type { ClaudeClient } from '../real/claude';
import { MockReportCaseDrafter, MockReportTriager } from './mock';
import { ClaudeReportCaseDrafter, ClaudeReportTriager } from './real';

/** `ai.reportes`: triage de «me pasó esto» y borrador de caso. Solo sugieren; decide contenido. */
export interface Reportes {
  triage: ReportTriager['triage'];
  draftCase: ReportCaseDrafter['draft'];
}

const reportes = (triager: ReportTriager, drafter: ReportCaseDrafter): Reportes => ({
  triage: (input) => triager.triage(input),
  draftCase: (input) => drafter.draft(input),
});

export const mockReportes = (): Reportes => reportes(new MockReportTriager(), new MockReportCaseDrafter());

/** Modelo rápido para ambos: clasificar y redactar un borrador corto. */
export const claudeReportes = (client: ClaudeClient, model: string): Reportes =>
  reportes(new ClaudeReportTriager(client, model), new ClaudeReportCaseDrafter(client, model));
