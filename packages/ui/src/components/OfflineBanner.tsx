import { useSyncExternalStore, type ReactNode } from 'react';
import { cx } from './cx';

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};

/** `navigator.onLine` y sus eventos `online`/`offline`. En el servidor se asume conectado. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

export interface OfflineBannerProps {
  /** Texto de la banda. No prometer envío automático si no hay cola de envío. */
  children?: ReactNode;
  className?: string;
}

/**
 * Banda ámbar «Sin conexión» (M24) arriba de la pantalla mientras el navegador no tiene red.
 * Solo existe sin conexión (`role="alert"`: se anuncia al aparecer); con red no deja nada en el DOM.
 */
export function OfflineBanner({ children = 'Sin conexión. Cuando vuelva la señal, sigue donde ibas.', className }: OfflineBannerProps) {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="alert" className={cx('sg-offline', className)}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 8.8a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16.2a5 5 0 0 1 6 0M3 3l18 18" />
      </svg>
      <span>{children}</span>
    </div>
  );
}
