import { CUPO_POR_FRANJA } from '@servigov/contracts';
import type { Repos } from '@servigov/db';
import type { Env } from '../../env';
import { createGraphAgenda } from './graph';
import { createLocalAgenda } from './local';
import type { AgendaProvider } from './provider';

export type { AgendaProvider, FranjaOcupada, Persona } from './provider';
export { AgendaConflictoError } from './provider';

type Registro = (obj: object, msg: string) => void;

/**
 * Elige el proveedor según el entorno. Por defecto, el local. `AGENDA_PROVIDER=graph` con sus cuatro
 * variables activa el adaptador de Microsoft 365; si falta alguna, se queda con el local y lo avisa.
 */
export function crearAgenda(env: Env, repos: Repos, now: () => Date, log: Registro = () => {}): AgendaProvider {
  const local = createLocalAgenda(repos, now, env.AGENDA_CUPO ?? CUPO_POR_FRANJA);
  if (env.AGENDA_PROVIDER !== 'graph') return local;
  const { AGENDA_GRAPH_TENANT_ID: tenantId, AGENDA_GRAPH_CLIENT_ID: clientId, AGENDA_GRAPH_CLIENT_SECRET: clientSecret, AGENDA_GRAPH_CALENDAR_USER: calendarUser } = env;
  if (!tenantId || !clientId || !clientSecret || !calendarUser) {
    log({}, 'AGENDA_PROVIDER=graph sin todas sus variables AGENDA_GRAPH_*: se usa la agenda local');
    return local;
  }
  return createGraphAgenda(local, { tenantId, clientId, clientSecret, calendarUser }, log);
}
