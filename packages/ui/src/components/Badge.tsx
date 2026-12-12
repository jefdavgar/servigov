import type { ReactNode } from 'react';
import { cx } from './cx';

/** ok: logrado · now: ahora · ask: pide atención · ai: IA · lock: bloqueado. */
export type BadgeTone = 'ok' | 'now' | 'ask' | 'ai' | 'lock';

export interface BadgeProps {
  tone: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone, children, className }: BadgeProps) {
  return <span className={cx('sg-badge', `sg-badge--${tone}`, className)}>{children}</span>;
}
