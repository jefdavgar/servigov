import { lazy, Suspense, type ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { AdminLayout, AppLayout, PublicLayout } from './layouts/ZoneLayout';
import { PAGES, type Zone } from './pages/catalog';
import { NotFoundPage } from './pages/NotFound';
import { Placeholder } from './pages/Placeholder';
import { ActivatePage } from './pages/public/Activate';
import { CodePage } from './pages/public/Code';
import { LandingPage } from './pages/public/Landing';
import { LoginPage } from './pages/public/Login';
import { RecoverPage } from './pages/public/Recover';
import { WelcomePage } from './pages/public/Welcome';
import { AcademiaPage } from './pages/public/Academia';
import { DiagnosticPage } from './pages/public/Diagnostic';
import { Root } from './root';
import { MyRoutePage } from './pages/app/MyRoute';
import { PracticePage } from './pages/app/Practice';
import { PracticeSessionPage } from './pages/app/PracticeSession';
import { FeedbackPage } from './pages/app/Feedback';
import { ClassPage, LessonPage } from './pages/app/Lesson';
import { CertificatePage, ResumePage } from './pages/app/Certificate';
import { ProgressPage } from './pages/app/Progress';
import { VerifyPage } from './pages/public/Verify';
import { MentorPage } from './pages/app/Mentor';
import { UsersPage } from './pages/admin/Users';
import { ReviewPage } from './pages/admin/Review';
import { DashboardPage } from './pages/admin/Dashboard';
import { CasesPage } from './pages/admin/Cases';
import { RoutesPage } from './pages/admin/Routes';
import { ReportsPage } from './pages/admin/Reports';
import { ActivitiesPage } from './pages/admin/Activities';
import { ApoyoPage } from './pages/app/Apoyo';
import { MisReportesPage, ReportarPage } from './pages/app/Reportes';
import { ActividadesPage } from './pages/app/Actividades';
import { SesionesPage } from './pages/app/Sesiones';
import { SessionsPage } from './pages/admin/Sessions';

const ROOTS: Record<Zone, string> = { publica: '/', app: '/app', admin: '/admin' };

/** Pantallas construidas, por ruta del catálogo. El resto muestra su placeholder. */
export const SCREENS: Record<string, () => ReactNode> = {
  '/': () => <LandingPage />,
  '/entrar': () => <LoginPage />,
  '/entrar/codigo': () => <CodePage />,
  '/activar': () => <ActivatePage />,
  '/recuperar': () => <RecoverPage />,
  '/bienvenida': () => <WelcomePage />,
  '/bienvenida/diagnostico': () => <DiagnosticPage />,
  '/app': () => <MyRoutePage />,
  '/app/leccion/:id': () => <LessonPage />,
  '/app/clase': () => <ClassPage />,
  '/app/practicar': () => <PracticePage />,
  '/app/certificado': () => <CertificatePage />,
  '/app/certificado/hoja-de-vida': () => <ResumePage />,
  '/app/avance': () => <ProgressPage />,
  '/app/apoyo': () => <ApoyoPage />,
  '/app/reportar': () => <ReportarPage />,
  '/app/reportes': () => <MisReportesPage />,
  '/app/actividades': () => <ActividadesPage />,
  '/app/sesiones': () => <SesionesPage />,
  '/verificar': () => <VerifyPage />,
  '/academia': () => <AcademiaPage />,
  '/verificar/:codigo': () => <VerifyPage />,
  '/app/practica/:id': () => <PracticeSessionPage />,
  '/app/devolucion/:attemptId': () => <FeedbackPage />,
  '/app/devolucion/:attemptId/mentora': () => <MentorPage />,
  '/admin': () => <DashboardPage />,
  '/admin/servidores': () => <UsersPage />,
  '/admin/casos': () => <CasesPage />,
  '/admin/rutas': () => <RoutesPage />,
  '/admin/revision': () => <ReviewPage />,
  '/admin/reportes': () => <ReportsPage />,
  '/admin/actividades': () => <ActivitiesPage />,
  '/admin/sesiones': () => <SessionsPage />,
};

/** Ruta relativa a su zona (`/app/avance` → `avance`; la raíz de la zona es índice). */
const childrenOf = (zone: Zone, standalone = false): RouteObject[] =>
  PAGES.filter((p) => p.zone === zone).map((page) => {
    const rel = page.path === ROOTS[zone] ? '' : page.path.slice(ROOTS[zone].length).replace(/^\//, '');
    const screen = SCREENS[page.path];
    // Placeholder de desarrollo solo en dev; en producción una pantalla sin construir es un 404.
    const element = screen ? screen() : import.meta.env.DEV ? <Placeholder page={page} standalone={standalone} /> : <NotFoundPage standalone={standalone} />;
    return rel === '' ? { index: true, element } : { path: rel, element };
  });

const notFound: RouteObject = { path: '*', element: <NotFoundPage /> };

export const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      { path: '/app', element: <AppLayout />, children: [...childrenOf('app'), notFound] },
      { path: '/admin', element: <AdminLayout />, children: [...childrenOf('admin'), notFound] },
      {
        path: '/',
        element: <PublicLayout />,
        children: [...childrenOf('publica', true), { path: '*', element: <NotFoundPage standalone /> }],
      },
    ],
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
