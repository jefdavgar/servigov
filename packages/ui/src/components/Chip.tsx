import type { ReactNode } from 'react';
import { cx } from './cx';

export interface ChipProps {
  children: ReactNode;
  /** Si se pasa, el chip es un botón conmutable (`aria-pressed`). */
  onClick?: () => void;
  selected?: boolean;
  icon?: ReactNode;
  className?: string;
}

export function Chip({ children, onClick, selected = false, icon, className }: ChipProps) {
  const cls = cx('sg-chip', selected && 'sg-chip--on', className);
  const content = (
    <>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      {children}
    </>
  );
  if (!onClick) return <span className={cls}>{content}</span>;
  return (
    <button type="button" className={cls} aria-pressed={selected} onClick={onClick}>
      {content}
    </button>
  );
}
