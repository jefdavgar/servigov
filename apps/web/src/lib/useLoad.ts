import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@servigov/contracts';

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/** Carga datos de la API al montar (y al cambiar `deps`). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [tick, setTick] = useState(0);
  const run = useCallback(fn, deps);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    run().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (e: unknown) =>
        alive &&
        setState({
          data: null,
          error: e instanceof ApiError ? e : new ApiError(0, 'error_red', 'No pudimos conectar. Revisa tu conexión.'),
          loading: false,
        }),
    );
    return () => {
      alive = false;
    };
  }, [run, tick]);

  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Mensaje para mostrar de cualquier error. */
export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Algo salió mal. Intenta de nuevo.';
