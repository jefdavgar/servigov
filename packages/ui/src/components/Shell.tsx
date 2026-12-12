import type { ComponentType, CSSProperties, ReactNode } from 'react';
import { cx } from './cx';

export interface NavItem {
  href: string;
  label: string;
  /** Icono de línea (decorativo). */
  icon?: ReactNode;
  /** Página actual: se marca con `aria-current="page"` y el estado activo turquesa. */
  active?: boolean;
  /** Texto corto de la barra inferior (teléfono), p. ej. «Ruta» en vez de «Mi ruta». */
  shortLabel?: string;
  /** Solo en la barra lateral (`desktop`) o solo en la barra inferior (`mobile`). */
  only?: 'mobile' | 'desktop';
  /** Botón central destacado de la barra inferior (Sofía). */
  fab?: boolean;
  /** Insignia junto al texto en la barra lateral (p. ej. «En vivo»). */
  badge?: ReactNode;
}

export interface ShellLinkProps {
  href: string;
  className: string;
  'aria-current'?: 'page';
  children: ReactNode;
}

const DefaultLink = ({ href, children, ...rest }: ShellLinkProps) => (
  <a href={href} {...rest}>
    {children}
  </a>
);

export interface ShellProps {
  nav: NavItem[];
  /** Nombre accesible de la navegación, p. ej. «Portal del servidor». */
  navLabel: string;
  children: ReactNode;
  /** Barra superior (título de la pantalla, acciones, avatar). */
  top?: ReactNode;
  brand?: ReactNode;
  /** Pie de la barra lateral en computador (tarjeta de Sofía, persona que entró). */
  sideFooter?: ReactNode;
  /** Componente de enlace del router (por defecto `<a>`). */
  LinkComponent?: ComponentType<ShellLinkProps>;
  className?: string;
}

export function Brand({ name = 'Servigov' }: { name?: string }) {
  return (
    <span className="sg-brand">
      <span className="sg-brand__logo" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M5 13c2.5 3.5 11.5 3.5 14 0M8 8.5h.01M16 8.5h.01" />
        </svg>
      </span>
      {name}
    </span>
  );
}

type Layout = 'responsive' | 'mobile' | 'desktop';

function ShellBase({
  nav,
  navLabel,
  children,
  top,
  brand = <Brand />,
  sideFooter,
  LinkComponent = DefaultLink,
  className,
  layout,
}: ShellProps & { layout: Layout }) {
  const side = nav.filter((i) => i.only !== 'mobile');
  const tabs = nav.filter((i) => i.only !== 'desktop');
  const style = { '--tabs': tabs.length } as CSSProperties;
  const link = (item: NavItem, cls: string, withLabel: ReactNode) => (
    <LinkComponent
      key={item.href}
      href={item.href}
      className={cls}
      {...(item.active ? { 'aria-current': 'page' as const } : {})}
    >
      {withLabel}
    </LinkComponent>
  );
  const body = (item: NavItem) => (
    <>
      {item.icon ? <span aria-hidden="true">{item.icon}</span> : null}
      <span>{item.label}</span>
      {item.badge ? <span className="sg-nav__badge">{item.badge}</span> : null}
    </>
  );
  const tabBody = (item: NavItem) => (
    <>
      {item.icon ? (
        <span className={item.fab ? 'sg-tab__fab' : undefined} aria-hidden="true">
          {item.icon}
        </span>
      ) : null}
      <span>{item.shortLabel ?? item.label}</span>
    </>
  );
  return (
    <div className={cx('sg-shell', layout !== 'responsive' && `sg-shell--${layout}`, className)} style={style}>
      <a className="sg-skip" href="#contenido">
        Saltar al contenido
      </a>
      <aside className="sg-shell__side">
        <div className="sg-shell__brand">{brand}</div>
        <nav className="sg-nav" aria-label={navLabel}>
          {side.map((item) => link(item, 'sg-nav__item', body(item)))}
        </nav>
        {sideFooter ? <div className="sg-shell__sidefoot">{sideFooter}</div> : null}
      </aside>
      <div className="sg-shell__main">
        {top ? <header className="sg-shell__top">{top}</header> : null}
        <main id="contenido" className="sg-shell__content" tabIndex={-1}>
          {children}
        </main>
      </div>
      <nav className="sg-shell__tabbar" aria-label={navLabel}>
        {tabs.map((item) => link(item, cx('sg-tab', item.fab && 'sg-tab--fab'), tabBody(item)))}
      </nav>
    </div>
  );
}

/**
 * Shell responsive por CSS (no por user-agent): barra lateral desde 768 px,
 * barra inferior hasta 767 px. Es el que usan las rutas `/app` y `/admin`.
 */
export function AppShell(props: ShellProps) {
  return <ShellBase {...props} layout="responsive" />;
}

/** Siempre con barra inferior (diseño de teléfono), sin importar el ancho. */
export function MobileShell(props: ShellProps) {
  return <ShellBase {...props} layout="mobile" />;
}

/** Siempre con barra lateral (diseño de computador), sin importar el ancho. */
export function DesktopShell(props: ShellProps) {
  return <ShellBase {...props} layout="desktop" />;
}
