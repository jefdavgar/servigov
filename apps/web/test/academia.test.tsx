import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { RECORRIDOS, rolDeSesion } from '../src/pages/public/academia-data';
import { routes } from '../src/routes';

afterEach(cleanup);
const renderAt = (path: string) => render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);

describe('Academia', () => {
  it('es pública y abre en el recorrido del servidor con sus pasos', async () => {
    renderAt('/academia');
    expect(await screen.findByRole('heading', { level: 1, name: 'Academia Servigov' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Servidor/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { level: 2, name: 'Entra con tu correo' })).toBeTruthy();
    expect(screen.getAllByRole('img').length).toBe(RECORRIDOS[0]!.pasos.length);
  });

  it('?rol= elige el recorrido y las pestañas lo cambian', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/academia?rol=mentora');
    expect(await screen.findByRole('heading', { level: 2, name: 'Bandeja de revisión' })).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: /Líder/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Tablero del programa' })).toBeTruthy();
    expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
  });

  it('cada paso tiene su captura y el rol de la sesión elige recorrido', () => {
    for (const r of RECORRIDOS) for (const p of r.pasos) expect(existsSync(resolve(process.cwd(), `public/academia/${p.img}.webp`)), p.img).toBe(true);
    expect(rolDeSesion('admin')).toBe('lider');
    expect(rolDeSesion('enlace')).toBe('enlace');
    expect(rolDeSesion(undefined)).toBe('servidor');
  });
});
