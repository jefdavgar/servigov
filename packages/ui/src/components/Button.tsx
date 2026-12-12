import type { ButtonHTMLAttributes } from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ok' | 'ghost';
export type ButtonSize = 'md' | 'sm';

export interface ButtonStyleProps {
  /** `primary`: degradado azul→turquesa, uno solo por pantalla. `ghost`: sobre fondos oscuros. */
  variant?: ButtonVariant;
  /** `md` 52 px, `sm` 44 px de alto (mínimo táctil). */
  size?: ButtonSize;
  block?: boolean;
}

/** Clases del botón, para dar su estilo a un enlace (`<Link className={buttonClass()}>`). */
export const buttonClass = ({ variant = 'primary', size = 'md', block = false }: ButtonStyleProps = {}) =>
  cx('sg-btn', `sg-btn--${variant}`, size === 'sm' && 'sg-btn--sm', block && 'sg-btn--block');

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleProps {}

export function Button({ variant, size, block, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={cx(buttonClass({ variant, size, block }), className)} {...rest} />;
}
