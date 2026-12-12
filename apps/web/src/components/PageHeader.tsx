import { useEffect, type ReactNode } from 'react';
import { cx } from '@servigov/ui';

export interface PageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  /** Junto al título (insignias). */
  badge?: ReactNode;
  /** A la derecha (botones). */
  actions?: ReactNode;
  /** En teléfono el título queda solo para el lector de pantalla (el tablero móvil no lo muestra). */
  srOnlyOnMobile?: boolean;
  /** Título de la pestaña (por defecto `title`). */
  docTitle?: string;
}

/** Encabezado de pantalla: h1 + bajada, como la barra superior de los tableros de computador. */
export function PageHeader({ title, subtitle, badge, actions, srOnlyOnMobile = false, docTitle }: PageHeaderProps) {
  useDocTitle(docTitle ?? title);
  return (
    <header className={cx('page-head', srOnlyOnMobile && 'page-head--desk')}>
      <div className="page-head__text">
        <div className="page-head__title">
          <h1 className="sg-t-l">{title}</h1>
          {badge}
        </div>
        {subtitle ? <p className="sg-t-s sg-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-head__actions">{actions}</div> : null}
    </header>
  );
}

export function useDocTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Servigov`;
  }, [title]);
}
