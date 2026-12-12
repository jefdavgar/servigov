import type { ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import {
  Award,
  BookOpen,
  ClipboardCheck,
  LayoutDashboard,
  MessageCircle,
  Route as RouteIcon,
  TrendingUp,
  Users,
  Waypoints,
} from 'lucide-react';
import { AppShell, Avatar, Brand, type NavItem, type ShellLinkProps } from '@servigov/ui';

const RouterLink = ({ href, ...rest }: ShellLinkProps) => <Link to={href} {...rest} />;

interface NavDef {
  href: string;
  label: string;
  icon: ReactNode;
}

const ICON = { size: 22, strokeWidth: 2 } as const;

const APP_NAV: NavDef[] = [
  { href: '/app', label: 'Mi ruta', icon: <RouteIcon {...ICON} /> },
  { href: '/app/practicar', label: 'Practicar', icon: <MessageCircle {...ICON} /> },
  { href: '/app/certificado', label: 'Certificado', icon: <Award {...ICON} /> },
  { href: '/app/avance', label: 'Mi avance', icon: <TrendingUp {...ICON} /> },
];

const ADMIN_NAV: NavDef[] = [
  { href: '/admin', label: 'Tablero', icon: <LayoutDashboard {...ICON} /> },
  { href: '/admin/servidores', label: 'Servidores', icon: <Users {...ICON} /> },
  { href: '/admin/casos', label: 'Casos', icon: <BookOpen {...ICON} /> },
  { href: '/admin/rutas', label: 'Rutas', icon: <Waypoints {...ICON} /> },
  { href: '/admin/revision', label: 'Revisión', icon: <ClipboardCheck {...ICON} /> },
];

/** Activo: coincidencia exacta para la raíz de la zona y por prefijo para el resto. */
export const isActive = (href: string, pathname: string, root: string): boolean =>
  href === root ? pathname === root : pathname === href || pathname.startsWith(`${href}/`);

function ZoneLayout({ defs, root, navLabel, who }: { defs: NavDef[]; root: string; navLabel: string; who: string }) {
  const { pathname } = useLocation();
  const nav: NavItem[] = defs.map((d) => ({ ...d, active: isActive(d.href, pathname, root) }));
  return (
    <AppShell
      nav={nav}
      navLabel={navLabel}
      LinkComponent={RouterLink}
      top={
        <>
          <span className="zone-top-brand">
            <Brand />
          </span>
          <Avatar name={who} size={40} />
        </>
      }
    >
      <Outlet />
    </AppShell>
  );
}

export const AppLayout = () => <ZoneLayout defs={APP_NAV} root="/app" navLabel="Portal del servidor" who="Andrea Rincón" />;
export const AdminLayout = () => (
  <ZoneLayout defs={ADMIN_NAV} root="/admin" navLabel="Administración" who="Marta Ruiz" />
);

export function PublicLayout() {
  return (
    <div className="public">
      <header className="public__top">
        <Link to="/" aria-label="Servigov, inicio">
          <Brand />
        </Link>
      </header>
      <main id="contenido" className="public__main">
        <Outlet />
      </main>
    </div>
  );
}
