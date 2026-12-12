import { Link, useLocation } from 'react-router';
import { CloudOff, KeyRound, SearchX } from 'lucide-react';
import type { ApiError } from '@servigov/contracts';
import { Button, buttonClass, EmptyState, ErrorState } from '@servigov/ui';
import { errorText } from '../lib/useLoad';

/** Salida de cada zona: a dónde volver cuando algo no existe. */
export function zoneExit(pathname: string): { href: string; label: string } {
  if (pathname === '/app' || pathname.startsWith('/app/')) return { href: '/app', label: 'Volver a mi ruta' };
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return { href: '/admin', label: 'Volver al panel' };
  return { href: '/', label: 'Ir al inicio' };
}

/**
 * Estado de carga o error de una pantalla (M24). Un 404 o 403 ofrece una salida (no tiene
 * sentido reintentar); sin sesión lleva a entrar; un fallo de red o del servidor, reintentar.
 * `level={1}` cuando el estado ocupa toda la pantalla (no hay otro h1).
 */
export function LoadState({ loading, error, onRetry, level = 2 }: { loading: boolean; error: ApiError | null; onRetry?: () => void; level?: 1 | 2 }) {
  const { pathname } = useLocation();
  if (loading) {
    return (
      <p className="load-state sg-muted" role="status" aria-live="polite">
        Cargando…
      </p>
    );
  }
  if (!error) return null;
  const raw = errorText(error);
  const text = /[.!?…]$/.test(raw) ? raw : `${raw}.`;
  if (error.status === 404 || error.status === 403) {
    const exit = zoneExit(pathname);
    return (
      <EmptyState
        tone="warn"
        role="alert"
        level={level}
        className="load-state"
        icon={<SearchX size={24} />}
        title={error.status === 404 ? 'No encontramos esto' : 'No tienes acceso a esta parte'}
        action={
          <Link to={exit.href} className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            {exit.label}
          </Link>
        }
      >
        {text}
      </EmptyState>
    );
  }
  if (error.status === 401) {
    return (
      <ErrorState
        level={level}
        className="load-state"
        icon={<KeyRound size={24} />}
        title="Tu sesión terminó"
        action={
          <Link to="/entrar" className={buttonClass({ variant: 'secondary', size: 'sm' })}>
            Entrar de nuevo
          </Link>
        }
      >
        Vuelve a entrar con el código de tu correo.
      </ErrorState>
    );
  }
  return (
    <ErrorState
      level={level}
      className="load-state"
      icon={<CloudOff size={24} />}
      title={error.status === 0 ? 'No pudimos conectar' : 'Algo falló'}
      action={
        onRetry ? (
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Intentar de nuevo
          </Button>
        ) : undefined
      }
    >
      {error.status === 0 ? 'Revisa tu conexión e intenta de nuevo.' : text}
    </ErrorState>
  );
}
