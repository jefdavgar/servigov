import type { MeActivateRequest, User } from '@servigov/contracts';
import { api } from '../api';

const KEY = 'sg.activacion';

/** M03/D02: guarda los datos de la invitación hasta que la persona valide su código. */
export function savePendingActivation(body: MeActivateRequest) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(body));
  } catch {
    /* sin almacenamiento: la cuenta se activa igual al entrar */
  }
}

/** Con la sesión ya abierta, activa la cuenta (POST /me/activar). Nunca bloquea la entrada. */
export async function activatePending(): Promise<User | null> {
  let body: MeActivateRequest | null = null;
  try {
    const raw = sessionStorage.getItem(KEY);
    body = raw ? (JSON.parse(raw) as MeActivateRequest) : null;
    sessionStorage.removeItem(KEY);
  } catch {
    return null;
  }
  if (!body || !api.meActivate) return null;
  try {
    return (await api.meActivate(body)).usuario;
  } catch {
    return null;
  }
}
