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
import { apiMode } from '../api';
import { ENTITY } from '../api/mock/data';
import { PersonSideCard, SofiaSideCard } from '../components/Sofia';
import { useSession } from '../session';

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

function ZoneLayout({
  defs,
  root,
  navLabel,
  who,
  sideFooter,
}: {
  defs: NavDef[];
  root: string;
  navLabel: string;
  who: string;
  sideFooter?: ReactNode;
}) {
  const { pathname } = useLocation();
  const nav: NavItem[] = defs.map((d) => ({ ...d, active: isActive(d.href, pathname, root) }));
  return (
    <AppShell
      nav={nav}
      navLabel={navLabel}
      LinkComponent={RouterLink}
      sideFooter={sideFooter}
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

/** Entidad mostrada bajo el nombre (dato ficticio del cliente simulado). */
export const ENTITY_NAME = apiMode === 'mock' ? ENTITY.nombre : 'Tu entidad';

const ROLE_LABEL = { servidor: 'Servidor', mentora: 'Mentora', admin: 'Líder de atención', contenido: 'Contenido' } as const;

export function AppLayout() {
  const { user } = useSession();
  const who = user?.nombre ?? 'Andrea Rincón';
  return (
    <ZoneLayout
      defs={APP_NAV}
      root="/app"
      navLabel="Portal del servidor"
      who={who}
      sideFooter={
        <>
          <SofiaSideCard />
          <PersonSideCard name={who} detail={ENTITY_NAME} />
        </>
      }
    />
  );
}

export function AdminLayout() {
  const { user } = useSession();
  const who = user && user.rol !== 'servidor' ? user : null;
  const name = who?.nombre ?? 'Marta Ruiz';
  return (
    <ZoneLayout
      defs={ADMIN_NAV}
      root="/admin"
      navLabel="Panel para entidades"
      who={name}
      sideFooter={<PersonSideCard name={name} detail={`${who ? ROLE_LABEL[who.rol] : 'Mentora'} · ${ENTITY_NAME}`} />}
    />
  );
}

/** Zona pública: cada pantalla pinta su propio marco (portada, entrada, bienvenida). */
export function PublicLayout() {
  return (
    <div className="public">
      <Outlet />
    </div>
  );
}

/** Marca enlazada al inicio. */
export const HomeBrand = () => (
  <Link to="/" className="home-brand" aria-label="Servigov, inicio">
    <Brand />
  </Link>
);
