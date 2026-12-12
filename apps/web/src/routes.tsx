import { lazy, Suspense } from 'react';
import type { RouteObject } from 'react-router';
import { AdminLayout, AppLayout, PublicLayout } from './layouts/ZoneLayout';
import { NOT_FOUND, PAGES, type Zone } from './pages/catalog';
import { Placeholder } from './pages/Placeholder';

const ROOTS: Record<Zone, string> = { publica: '/', app: '/app', admin: '/admin' };

/** Ruta relativa a su zona (`/app/avance` → `avance`; la raíz de la zona es índice). */
const childrenOf = (zone: Zone): RouteObject[] =>
  PAGES.filter((p) => p.zone === zone).map((page) => {
    const rel = page.path === ROOTS[zone] ? '' : page.path.slice(ROOTS[zone].length).replace(/^\//, '');
    const element = <Placeholder page={page} />;
    return rel === '' ? { index: true, element } : { path: rel, element };
  });

const notFound: RouteObject = { path: '*', element: <Placeholder page={NOT_FOUND} /> };

export const routes: RouteObject[] = [
  { path: '/app', element: <AppLayout />, children: [...childrenOf('app'), notFound] },
  { path: '/admin', element: <AdminLayout />, children: [...childrenOf('admin'), notFound] },
  {
    path: '/',
    element: <PublicLayout />,
    children: [...childrenOf('publica'), notFound],
  },
];

// Galería de componentes: solo en desarrollo (no entra al build de producción).
if (import.meta.env.DEV) {
  const UiGallery = lazy(() => import('./dev/UiGallery'));
  routes.unshift({
    path: '/_ui',
    element: (
      <Suspense fallback={null}>
        <UiGallery />
      </Suspense>
    ),
  });
}
