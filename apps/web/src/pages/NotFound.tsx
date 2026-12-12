import { Link, useLocation } from 'react-router';
import { SearchX } from 'lucide-react';
import { buttonClass, EmptyState } from '@servigov/ui';
import { HomeBrand } from '../layouts/ZoneLayout';
import { useDocTitle } from '../components/PageHeader';
import { zoneExit } from '../components/LoadState';

/** M24 · ruta que no existe: titular, una frase y una sola salida según la zona. */
export function NotFoundPage({ standalone = false }: { standalone?: boolean }) {
  useDocTitle('No encontramos esta página');
  const { pathname } = useLocation();
  const exit = zoneExit(pathname);
  const body = (
    <EmptyState
      level={1}
      className="not-found"
      icon={<SearchX size={28} />}
      title="No encontramos esta página"
      action={
        <Link to={exit.href} className={buttonClass()}>
          {exit.href === '/app' ? 'Ir a mi ruta' : exit.href === '/admin' ? 'Ir al panel' : 'Ir al inicio'}
        </Link>
      }
    >
      Puede que el enlace esté incompleto o que la página ya no exista.
    </EmptyState>
  );
  return standalone ? (
    <>
      <header className="verify__top">
        <HomeBrand />
      </header>
      <main id="contenido" className="public__main public__main--state">
        {body}
      </main>
    </>
  ) : (
    body
  );
}
