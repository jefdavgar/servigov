import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { createMockClient } from '../src/api/mock';
import { PAGES } from '../src/pages/catalog';
import { routes } from '../src/routes';

afterEach(cleanup);

const renderAt = (path: string) => render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

describe('web', () => {
  it('cada ruta del catálogo muestra su título y tableros', async () => {
    for (const page of PAGES) {
      const url = page.path.replace(/:([A-Za-z]+)/g, 'x1');
      renderAt(url);
      expect(await screen.findByRole('heading', { level: 1, name: page.title })).toBeTruthy();
      expect(screen.getByText(`Tablero ${page.boards.join(' · ')}`)).toBeTruthy();
      cleanup();
    }
  });

  it('/app usa el shell con la página actual marcada', async () => {
    renderAt('/app/avance');
    await screen.findByRole('heading', { level: 1, name: 'Mi avance' });
    const current = screen.getAllByRole('link', { current: 'page' });
    expect(current.length).toBeGreaterThan(0);
    expect(current.every((a) => a.textContent?.includes('Mi avance'))).toBe(true);
  });

  it('ruta desconocida muestra M24', async () => {
    renderAt('/no-existe');
    expect(await screen.findByText('Tablero M24')).toBeTruthy();
  });

  it('el mock cumple ApiClient y marca lo pendiente', async () => {
    const api = createMockClient();
    await expect(api.health()).resolves.toEqual({ ok: true, version: 'mock' });
    await expect(api.myRoute()).rejects.toMatchObject({ status: 501, code: 'mock_pendiente' });
  });
});
