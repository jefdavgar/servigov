import type { ElementType, HTMLAttributes } from 'react';
import { cx } from './cx';

export type CardTone = 'default' | 'hero' | 'ai' | 'warn' | 'win' | 'sea';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  tone?: CardTone;
  /** Elemento HTML (por defecto `div`; usa `section` o `article` con encabezado). */
  as?: ElementType;
}

export function Card({ tone = 'default', as: Tag = 'div', className, ...rest }: CardProps) {
  return <Tag className={cx('sg-card', tone !== 'default' && `sg-card--${tone}`, className)} {...rest} />;
}
