import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

export type EmptyStateTone = 'default' | 'warn' | 'error';

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Ícono o ilustración; se oculta al lector de pantalla. */
  icon?: ReactNode;
  title: ReactNode;
  /** Una frase de apoyo. */
  children?: ReactNode;
  /** Un solo botón o enlace con la salida (p. ej. «Seguir mi ruta»). */
  action?: ReactNode;
  /** `default` vacío · `warn` aviso · `error` algo falló (fondo rojo claro, como «No pudimos usar tu micrófono»). */
  tone?: EmptyStateTone;
  /** Nivel del título: 1 si el estado es toda la página (404), 2 si va dentro de una pantalla. */
  level?: 1 | 2 | 3;
  as?: ElementType;
}

/** Estado vacío o de error (M24): ícono, título, una frase y una salida. */
export function EmptyState({ icon, title, children, action, tone = 'default', level = 2, as: Tag = 'section', className, ...rest }: EmptyStateProps) {
  const H = `h${level}` as const;
  return (
    <Tag className={cx('sg-empty', tone !== 'default' && `sg-empty--${tone}`, className)} {...rest}>
      {icon ? (
        <span className="sg-empty__icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <H className="sg-empty__title">{title}</H>
      {children ? <p className="sg-empty__text">{children}</p> : null}
      {action ? <div className="sg-empty__action">{action}</div> : null}
    </Tag>
  );
}

/** Error con salida: tono rojo y `role="alert"` para que el lector lo anuncie. */
export function ErrorState(props: Omit<EmptyStateProps, 'tone'>) {
  return <EmptyState role="alert" {...props} tone="error" />;
}
