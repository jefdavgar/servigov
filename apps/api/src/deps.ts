import type { Repos } from '@servigov/db';

/** Dependencias con E/S que recibe la app (inyectadas: en pruebas, PGlite en memoria y dobles). */
export interface AppDeps {
  repos: Repos;
  now: () => Date;
}
