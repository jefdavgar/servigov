import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Nombre accesible obligatorio: el botón solo muestra un ícono. */
  label: string;
  icon: ReactNode;
  /** `cta`: degradado (enviar). `ai`: violeta (Sofía, voz). `soft`: blanco con sombra. `plain`: sin fondo. */
  variant?: 'cta' | 'ai' | 'soft' | 'plain';
  size?: 'md' | 'lg';
}

/** Botón redondo de solo ícono, 44 px (md) o 52 px (lg). */
export function IconButton({ label, icon, variant = 'plain', size = 'md', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx('sg-iconbtn', `sg-iconbtn--${variant}`, size === 'lg' && 'sg-iconbtn--lg', className)}
      {...rest}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}
