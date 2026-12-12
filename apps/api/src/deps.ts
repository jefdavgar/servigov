import type { Analitica } from '@servigov/analitica';
import type { Repos } from '@servigov/db';
import type { Decisiones } from '@servigov/decisiones';
import type { Fuentes } from '@servigov/fuentes';
import type { AiServices } from './services/ai';
import type { Mailer } from './services/mailer';

/** Dependencias con E/S que recibe la app (inyectadas: en pruebas, PGlite en memoria y dobles). */
export interface AppDeps {
  repos: Repos;
  mailer: Mailer;
  ai: AiServices;
  /** Copia de solo lectura de `events` para el tablero (memoria o ClickHouse). */
  analitica: Analitica;
  /** Jev (TypeSafe): ordena y sugiere; nunca aprueba, califica ni certifica. */
  decisiones: Decisiones;
  /** Trámites SUIT y entidades SIGEP (Croma o copias guardadas). */
  fuentes: Fuentes;
  now: () => Date;
}
