import { useEffect, useState } from 'react';
import type { Device, SessionKind } from '@servigov/contracts';
import { api } from '../api';

/*
 * Sesiones de uso del programa: el cliente crea el `sesionId` al abrir una lección, una clase,
 * una práctica o un repaso (`startSession`) y, al cerrar, la persona puede calificarla de 1 a 5
 * (`rateSession`, opcional). La sesión por calificar se guarda en `sessionStorage` por tipo,
 * así la práctica (que termina en otra pantalla, la devolución) también la encuentra.
 */

const KEY = 'sg.sesion.calificar';

/** Teléfono por ancho (como el shell: hasta 767 px). */
export const dispositivo = (): Device =>
  typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches ? 'movil' : 'pc';

const nuevoId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

type Pendientes = Partial<Record<SessionKind, string>>;
const leer = (): Pendientes => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Pendientes;
  } catch {
    return {};
  }
};
const escribir = (p: Pendientes) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* modo privado */
  }
};

export const sesionPorCalificar = (tipo: SessionKind): string | null => leer()[tipo] ?? null;
export const olvidarSesion = (tipo: SessionKind) => {
  const p = leer();
  delete p[tipo];
  escribir(p);
};

/** Evita abrir dos veces la misma sesión (modo estricto de React monta dos veces). */
const recientes = new Map<string, { id: string; at: number }>();

/** Abre una sesión y la deja lista para calificar. Nunca bloquea la pantalla si falla. */
export function iniciarSesion(tipo: SessionKind, refId?: string): string {
  const k = `${tipo}:${refId ?? ''}`;
  const prev = recientes.get(k);
  if (prev && Date.now() - prev.at < 5000) return prev.id;
  const sesionId = nuevoId();
  recientes.set(k, { id: sesionId, at: Date.now() });
  escribir({ ...leer(), [tipo]: sesionId });
  api.startSession?.({ sesionId, tipo, dispositivo: dispositivo(), ...(refId ? { refId } : {}) }).catch(() => {
    /* sin red o sin endpoint: la pantalla sigue */
  });
  return sesionId;
}

/** Abre la sesión al montar (o al cambiar de actividad). */
export function useSesion(tipo: SessionKind, refId: string | undefined, on = true) {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    setId(iniciarSesion(tipo, refId));
  }, [tipo, refId, on]);
  return id;
}
