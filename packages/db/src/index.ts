// Acceso a datos: esquema, migraciones y semillas (PGlite en local, Postgres vía DATABASE_URL).
export * as schema from './schema';
export type { AttemptSystemFlag, CertificateUnitRecord, StoredRouteSuggestion } from './schema';
export * from './client';
export * from './repos';
export type { ReportRow } from './repos-reportes';
export * from './repos-programa';
export { denominadoresPrograma } from './tablero-programa';
export { seed, SEED, lessonId, loadPracticeCases } from './seed';
export type { AgendaConflicto, AgendaResultado, ServidorAgenda } from './agenda';
