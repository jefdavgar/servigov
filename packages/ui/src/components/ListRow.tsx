import type { ElementType, HTMLAttributes, ReactNode } from 'react';
import { cx } from './cx';

/** Tipo de paso (color del ícono, prototipo `k-*`). */
export type ListRowKind = 'video' | 'clase' | 'quiz' | 'voz' | 'cert';

export interface ListRowProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  kind: ListRowKind;
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** `hecha` pone la marca de logrado; `bloqueada` la deja punteada y gris. */
  status?: 'hecha' | 'ahora' | 'bloqueada';
  /** Al final de la fila (insignia, flecha). */
  trailing?: ReactNode;
  /** Elemento (por defecto `div`; usa el `Link` del router para filas navegables). */
  as?: ElementType;
  [key: string]: unknown;
}

/** Fila de lección o tarea (prototipo `lrow`). */
export function ListRow({ kind, icon, title, subtitle, status, trailing, as: Tag = 'div', className, ...rest }: ListRowProps) {
  return (
    <Tag className={cx('sg-lrow', status && `sg-lrow--${status}`, className)} {...rest}>
      <span className={cx('sg-lrow__k', `sg-lrow__k--${kind}`)} aria-hidden="true">
        {icon}
      </span>
      <span className="sg-lrow__tx">
        <b>{title}</b>
        {subtitle ? <span>{subtitle}</span> : null}
      </span>
      {trailing ? <span className="sg-lrow__end">{trailing}</span> : null}
    </Tag>
  );
}
