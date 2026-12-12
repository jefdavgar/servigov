import type { CSSProperties } from 'react';
import { cx } from './cx';

export interface AvatarProps {
  /** Nombre de la persona o del agente; da las iniciales y el texto alternativo. */
  name: string;
  src?: string;
  /** Agente de IA (Sofía, ciudadano simulado): aro con el degradado de la tutora. */
  ai?: boolean;
  size?: number;
  /** Decorativo cuando el nombre ya está escrito al lado. */
  decorative?: boolean;
  className?: string;
}

export const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

export function Avatar({ name, src, ai = false, size = 40, decorative = false, className }: AvatarProps) {
  const style = { '--size': `${size}px` } as CSSProperties;
  const a11y = decorative ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': ai ? `${name} (IA)` : name };
  const inner = src ? <img src={src} alt="" /> : <span aria-hidden="true">{initials(name)}</span>;
  return (
    <span className={cx('sg-avatar', ai && 'sg-avatar--ai', className)} style={style} {...a11y}>
      {ai ? <span className="sg-avatar__inner">{inner}</span> : inner}
    </span>
  );
}
