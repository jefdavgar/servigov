import type { Repos } from '@servigov/db';
import type { Mailer } from './services/mailer';

/** Dependencias con E/S que recibe la app (inyectadas: en pruebas, PGlite en memoria y dobles). */
export interface AppDeps {
  repos: Repos;
  mailer: Mailer;
  now: () => Date;
}
