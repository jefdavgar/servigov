import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, type User } from '@servigov/contracts';
import { api } from './api';

/*
 * Sesión del lado del navegador: la API real usa una cookie httpOnly; aquí solo guardamos
 * a la persona que entró (para saludarla y pintar la barra lateral) y el correo del paso
 * de código. Vive en sessionStorage: se borra al cerrar la pestaña. Al abrir, `authMe`
 * confirma quién tiene la sesión (la cookie manda); al salir, `authLogout` la borra.
 */

const KEY_USER = 'sg.usuario';
const KEY_EMAIL = 'sg.correo';
/**
 * Indicio de que hay una cookie de sesión (sin datos personales: solo «1»). Sin él no se
 * pregunta `authMe` al abrir, así la primera visita no deja 401 esperados en la consola.
 */
const KEY_HINT = 'sg.sesion';
const hint = {
  get: () => {
    try {
      return localStorage.getItem(KEY_HINT) === '1';
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) localStorage.setItem(KEY_HINT, '1');
      else localStorage.removeItem(KEY_HINT);
    } catch {
      /* modo privado */
    }
  },
};

const read = <T,>(key: string): T | null => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* modo privado: seguimos en memoria */
  }
};

interface SessionValue {
  user: User | null;
  /** Correo al que se envió el código (paso M04). */
  pendingEmail: string | null;
  setPendingEmail: (email: string | null) => void;
  signIn: (user: User) => void;
  signOut: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => read<User>(KEY_USER));
  const [pendingEmail, setPending] = useState<string | null>(() => read<string>(KEY_EMAIL));

  const setPendingEmail = useCallback((email: string | null) => {
    write(KEY_EMAIL, email);
    setPending(email);
  }, []);
  const signIn = useCallback((u: User) => {
    write(KEY_USER, u);
    write(KEY_EMAIL, null);
    hint.set(true);
    setUser(u);
    setPending(null);
  }, []);
  const signOut = useCallback(() => {
    write(KEY_USER, null);
    hint.set(false);
    setUser(null);
    api.authLogout().catch(() => undefined);
  }, []);

  useEffect(() => {
    // Sin persona guardada ni indicio de sesión, `authMe` solo daría un 401 esperado.
    if (!read<User>(KEY_USER) && !hint.get()) return;
    let alive = true;
    api.authMe().then(
      ({ usuario }) => {
        if (!alive) return;
        write(KEY_USER, usuario);
        hint.set(true);
        setUser(usuario);
      },
      (e: unknown) => {
        if (alive && e instanceof ApiError && e.status === 401) {
          write(KEY_USER, null);
          hint.set(false);
          setUser(null);
        }
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo(
    () => ({ user, pendingEmail, setPendingEmail, signIn, signOut }),
    [user, pendingEmail, setPendingEmail, signIn, signOut],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession fuera de SessionProvider');
  return ctx;
}
