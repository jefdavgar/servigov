import { useEffect } from 'react';
import { Badge } from '@servigov/ui';
import type { PageDef } from './catalog';

/** Pantalla pendiente: título y tableros del prototipo con los que se compara en QA. */
export function Placeholder({ page }: { page: PageDef }) {
  useEffect(() => {
    document.title = `${page.title} · Servigov`;
  }, [page.title]);

  return (
    <section className="placeholder" aria-labelledby="titulo-pagina">
      <p className="sg-eyebrow">Tablero {page.boards.join(' · ')}</p>
      <h1 id="titulo-pagina" className="sg-t-l">
        {page.title}
      </h1>
      <p className="sg-muted">
        <Badge tone="lock">Pendiente</Badge> <code>{page.path}</code>
      </p>
    </section>
  );
}
