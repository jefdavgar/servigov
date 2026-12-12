import type { ReactNode } from 'react';
import { cx } from './cx';

export interface ToastProps {
  children: ReactNode;
  /** Si es false no se pinta, pero la región viva sigue en el DOM para anunciar el siguiente mensaje. */
  open: boolean;
  className?: string;
}

/** Aviso breve abajo al centro; el lector de pantalla lo anuncia (`role="status"`). */
export function Toast({ children, open, className }: ToastProps) {
  return (
    <div role="status" aria-live="polite" className={cx('sg-toast', !open && 'sg-toast--off', className)}>
      {open ? children : null}
    </div>
  );
}
