import type { CSSProperties } from 'react';
import { cx } from './cx';

export interface SofiaAvatarProps {
  /** Lado en px (incluye el aro con el degradado de la tutora). */
  size?: number;
  /** Decorativo cuando «Sofía» ya está escrito al lado. */
  decorative?: boolean;
  className?: string;
}

/**
 * Ilustración propia de Sofía, la tutora con IA: retrato simple con diadema de voz.
 * Colores solo desde tokens (clases `sg-sofia__*`). El lector oye «Sofía, tutora con IA».
 */
export function SofiaAvatar({ size = 40, decorative = false, className }: SofiaAvatarProps) {
  const style = { '--size': `${size}px` } as CSSProperties;
  const a11y = decorative ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': 'Sofía, tutora con IA' };
  return (
    <span className={cx('sg-avatar', 'sg-avatar--ai', 'sg-sofia', className)} style={style} {...a11y}>
      <span className="sg-avatar__inner">
        <svg viewBox="0 0 120 120" width="100%" height="100%" aria-hidden="true" focusable="false">
          <circle className="sg-sofia__bg" cx="60" cy="60" r="60" />
          <path className="sg-sofia__hair" d="M34 58c0-20 12-34 26-34s26 14 26 34v18c0 4-3 7-7 7H41c-4 0-7-3-7-7z" />
          <path className="sg-sofia__shirt" d="M20 122c3-22 19-34 40-34s37 12 40 34z" />
          <path className="sg-sofia__collar" d="M50 89l10 10 10-10z" />
          <rect className="sg-sofia__skin" x="54" y="72" width="12" height="15" rx="3" />
          <ellipse className="sg-sofia__skin" cx="60" cy="58" rx="18" ry="20" />
          <path className="sg-sofia__hair" d="M41 53c2-13 10-21 19-21 10 0 18 8 19 19-8 0-17-4-22-10-4 6-9 10-16 12z" />
          <circle className="sg-sofia__cheek" cx="48" cy="65" r="3.2" />
          <circle className="sg-sofia__cheek" cx="72" cy="65" r="3.2" />
          <circle className="sg-sofia__ink" cx="53" cy="59" r="2.2" />
          <circle className="sg-sofia__ink" cx="67" cy="59" r="2.2" />
          <path className="sg-sofia__smile" d="M54 67c3 3 9 3 12 0" />
          <path className="sg-sofia__band" d="M38 57a22 22 0 0 1 44 0" />
          <rect className="sg-sofia__set" x="34" y="53" width="7" height="12" rx="3.5" />
          <path className="sg-sofia__boom" d="M38 64c2 8 8 11 15 11" />
          <circle className="sg-sofia__set" cx="54" cy="75" r="2.6" />
        </svg>
      </span>
    </span>
  );
}
