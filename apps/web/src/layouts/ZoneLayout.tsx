import type { ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import {
  GraduationCap,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Inbox,
  Radio,
  ClipboardCheck,
  LayoutDashboard,
  MessageCircle,
  MessageSquareWarning,
  Route as RouteIcon,
  TrendingUp,
  Users,
  Waypoints,
} from 'lucide-react';
import type { Role } from '@servigov/contracts';
import { AppShell, Avatar, Brand, SofiaAvatar, type NavItem, type ShellLinkProps } from '@servigov/ui';
import { apiMode } from '../api';
import { ENTITY } from '../api/mock/data';
import { PersonSideCard, SofiaSideCard } from '../components/Sofia';
import { ApoyoBoton } from '../pages/app/Apoyo';
import { useSession } from '../session';
import { rolDeSesion } from '../pages/public/academia-data';

const RouterLink = ({ href, ...rest }: ShellLinkProps) => <Link to={href} {...rest} />;

type NavDef = Omit<NavItem, 'active'> & { icon: ReactNode; roles?: Role[] };

const ICON = { size: 22, strokeWidth: 2 } as const;

/**
 * Barra lateral (computador): Mi ruta, Clase en vivo, Practicar, Certificados, Mi avance.
 * Barra inferior (teléfono): Ruta, Practicar, Sofía (botón central), Logros, Avance.
 */
const APP_NAV: NavDef[] = [
  { href: '/app', label: 'Mi ruta', shortLabel: 'Ruta', icon: <RouteIcon {...ICON} /> },
  { href: '/app/clase?modo=voz', label: 'Clase en vivo', only: 'desktop', badge: 'En vivo', icon: <Radio {...ICON} /> },
  { href: '/app/practicar', label: 'Practicar', icon: <MessageCircle {...ICON} /> },
  { href: '/app/clase', label: 'Clase con Sofía', shortLabel: 'Sofía', only: 'mobile', fab: true, icon: <SofiaAvatar size={48} decorative /> },
  { href: '/app/certificado', label: 'Certificados', shortLabel: 'Logros', icon: <Award {...ICON} /> },
  { href: '/app/avance', label: 'Mi avance', shortLabel: 'Avance', icon: <TrendingUp {...ICON} /> },
  // Programa: en el teléfono van como atajos en Mi ruta (la barra inferior ya tiene cinco).
  { href: '/app/actividades', label: 'Actividades', only: 'desktop', icon: <CalendarDays {...ICON} /> },
  { href: '/app/sesiones', label: 'Mis sesiones', only: 'desktop', icon: <CalendarCheck {...ICON} /> },
  { href: '/app/reportar', label: 'Me pasó esto', only: 'desktop', icon: <MessageSquareWarning {...ICON} /> },
];

/** Menú del panel por rol (en este orden; en teléfono caben 5, el resto queda en computador). */
const ADMIN_NAV: NavDef[] = [
  { href: '/admin', label: 'Tablero', icon: <LayoutDashboard {...ICON} />, roles: ['admin', 'mentora', 'enlace'] },
  { href: '/admin/reportes', label: 'Reportes', icon: <Inbox {...ICON} />, roles: ['admin', 'contenido'] },
  { href: '/admin/actividades', label: 'Actividades', icon: <CalendarDays {...ICON} />, roles: ['admin', 'contenido', 'enlace'] },
  { href: '/admin/revision', label: 'Revisión', icon: <ClipboardCheck {...ICON} />, roles: ['admin', 'mentora'] },
  { href: '/admin/casos', label: 'Casos', icon: <BookOpen {...ICON} />, roles: ['admin', 'contenido'] },
  { href: '/admin/servidores', label: 'Servidores', icon: <Users {...ICON} />, roles: ['admin', 'mentora', 'enlace'] },
  { href: '/admin/rutas', label: 'Rutas', icon: <Waypoints {...ICON} />, roles: ['admin', 'mentora', 'contenido'] },
  { href: '/admin/sesiones', label: 'Sesiones', icon: <CalendarCheck {...ICON} />, roles: ['admin', 'enlace'] },
];
const MOBILE_TABS = 5;

/** Entradas del rol (sin sesión, las del equipo del programa); más de 5 en teléfono pasan solo a computador. */
export const adminNavFor = (rol: Role | null | undefined): NavDef[] =>
  ADMIN_NAV.filter((d) => !d.roles || d.roles.includes(rol ?? 'admin')).map((d, i) => (i >= MOBILE_TABS ? { ...d, only: 'desktop' as const } : d));

/** Activo: coincidencia exacta para la raíz de la zona y por prefijo para el resto (sin la consulta). */
export const isActive = (href: string, pathname: string, root: string): boolean => {
  const path = href.split('?')[0]!;
  return path === root ? pathname === root : pathname === path || pathname.startsWith(`${path}/`);
};

function ZoneLayout({
  defs,
  root,
  navLabel,
  who,
  sideFooter,
  topExtra,
  floating,
}: {
  defs: NavDef[];
  root: string;
  navLabel: string;
  who: string;
  sideFooter?: ReactNode;
  /** Junto al avatar de la barra superior. */
  topExtra?: ReactNode;
  /** Botón fijo sobre el contenido (teléfono). */
  floating?: ReactNode;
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
          {topExtra}
          <Avatar name={who} size={40} />
        </>
      }
    >
      <Outlet />
      {floating}
    </AppShell>
  );
}

/** Entidad mostrada bajo el nombre (dato ficticio del cliente simulado). */
export const ENTITY_NAME = apiMode === 'mock' ? ENTITY.nombre : 'Tu entidad';

const ROLE_LABEL = { servidor: 'Servidor', mentora: 'Mentora', admin: 'Equipo del programa', contenido: 'Contenido', enlace: 'Enlace de entidad' } as const;

export function AppLayout() {
  const { user } = useSession();
  const who = user?.nombre ?? 'Laura Gómez';
  return (
    <ZoneLayout
      defs={APP_NAV}
      root="/app"
      navLabel="Portal del servidor"
      who={who}
      topExtra={
        <>
          <ApoyoBoton variante="barra" />
          <AcademiaLink rol="servidor" />
        </>
      }
      floating={<ApoyoBoton variante="fijo" />}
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
  const name = who?.nombre ?? 'Marta Peña';
  return (
    <ZoneLayout
      defs={adminNavFor(user?.rol)}
      root="/admin"
      navLabel="Panel para entidades"
      who={name}
      topExtra={<AcademiaLink rol={user?.rol} />}
      sideFooter={<PersonSideCard name={name} detail={`${who ? ROLE_LABEL[who.rol] : 'Mentora'} · ${ENTITY_NAME}`} />}
    />
  );
}

/** Acceso a la Academia (guía visual) en la barra superior, abierto en el recorrido del rol. */
export function AcademiaLink({ rol }: { rol?: string | null }) {
  return (
    <Link to={`/academia?rol=${rolDeSesion(rol)}`} className="academia-link" aria-label="Academia: cómo usar Servigov" title="Academia">
      <GraduationCap size={20} aria-hidden="true" />
      <span className="academia-link__txt">Academia</span>
    </Link>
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
