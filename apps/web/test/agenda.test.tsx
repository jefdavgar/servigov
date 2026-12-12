import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockClient, resetMockData, sharedMockDb } from '../src/api/mock';
import { routes } from '../src/routes';

// Lunes 14-dic-2026, 8:00 en Bogotá. Solo se finge la fecha: los temporizadores siguen reales.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-14T13:00:00.000Z') });
  sessionStorage.clear();
  localStorage.clear();
  resetMockData();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
};

describe('Mis sesiones (servidor)', () => {
  it('muestra el progreso «1 de 3», la semana y agenda la segunda sesión después de la primera', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app/sesiones');
    expect(await screen.findByRole('heading', { name: /1 de 3 agendadas/ })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Sesiones agendadas' }).getAttribute('aria-valuenow')).toBe('33');
    expect(within(screen.getByRole('list')).getByText('Sesión 1')).toBeTruthy();
    // Semana de hoy: lunes a viernes; no se puede ir al pasado.
    expect(screen.getByText('14 a 18 dic')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Semana anterior' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByRole('button', { pressed: false, name: /^(lun|mar|mié|jue|vie)/ }).length + screen.getAllByRole('button', { pressed: true, name: /^(lun|mar|mié|jue|vie)/ }).length).toBe(5);

    // La sesión 1 es el 15 a las 10:00: el lunes ya empezó y el martes tiene otra sesión.
    await user.click(screen.getByRole('button', { name: /^lun 14 dic/ }));
    expect(screen.getAllByRole('button', { name: /Pasó|Fuera de orden/ }).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: /^mar 15 dic/ }));
    for (const b of within(screen.getByRole('group', { name: /^Franjas/ })).getAllByRole('button')) expect((b as HTMLButtonElement).disabled).toBe(true);

    // El miércoles sí: primera franja con cupo.
    await user.click(screen.getByRole('button', { name: /^mié 16 dic/ }));
    const franjas = within(screen.getByRole('group', { name: /^Franjas/ })).getAllByRole('button') as HTMLButtonElement[];
    expect(franjas).toHaveLength(6);
    const libre = franjas.find((b) => !b.disabled)!;
    const confirmar = screen.getByRole('button', { name: 'Agendar' }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);
    await user.click(libre);
    expect(confirmar.disabled).toBe(false);
    await user.click(confirmar);
    expect(await screen.findByRole('heading', { name: /2 de 3 agendadas/ })).toBeTruthy();
    expect(await screen.findByText('Sesión 2 agendada')).toBeTruthy();
  });

  it('semana siguiente, festivo del 25-dic y cancelar con confirmación', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app/sesiones');
    await screen.findByRole('heading', { name: /1 de 3 agendadas/ });
    await user.click(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(await screen.findByText('21 a 25 dic')).toBeTruthy();
    expect((screen.getByRole('button', { name: /^vie 25 dic, festivo/ }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Semana anterior' }));
    await screen.findByText('14 a 18 dic');

    await user.click(screen.getByRole('button', { name: 'Cancelar la sesión 1' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar' }));
    expect(await screen.findByRole('heading', { name: /0 de 3 agendadas/ })).toBeTruthy();
    expect(await screen.findByText('Sesión 1 cancelada')).toBeTruthy();
  });

  it('el mock aplica las mismas reglas que la API', async () => {
    const client = createMockClient({ db: sharedMockDb() });
    const mis = await client.mySessions!();
    expect(mis.sesiones).toHaveLength(1);
    const primera = mis.sesiones[0]!;
    await expect(client.bookSession!({ fecha: primera.fecha, hora: '15:00' })).rejects.toMatchObject({ code: 'mismo_dia' });
    await expect(client.bookSession!({ fecha: '2026-12-19', hora: '07:00' })).rejects.toMatchObject({ code: 'dia_no_habil' });
    await expect(client.bookSession!({ fecha: '2026-12-25', hora: '07:00' })).rejects.toMatchObject({ code: 'dia_no_habil' });
    await expect(client.bookSession!({ fecha: '2026-12-14', hora: '07:00' })).rejects.toMatchObject({ code: 'en_el_pasado' });
    await expect(client.bookSession!({ fecha: '2026-12-09', hora: '09:00' as '07:00' })).rejects.toMatchObject({ code: 'datos_invalidos' });
  });
});

describe('Sesiones de mi entidad (enlace)', () => {
  it('quién agendó, quién no, y los completos; filtra a quienes faltan', async () => {
    sharedMockDb().currentUserId = 'u-sergio';
    const user = userEvent.setup({ delay: null });
    renderAt('/admin/sesiones');
    expect(await screen.findByRole('heading', { name: 'Sesiones de mi entidad' })).toBeTruthy();
    const completas = (await screen.findByText('Completas (3 de 3)')).closest('.kpi')!;
    expect(within(completas as HTMLElement).getByText('1')).toBeTruthy(); // Paula Méndez
    const paula = (await screen.findByText('Paula Méndez')).closest('li')!;
    expect(within(paula).getByText('3 de 3')).toBeTruthy();
    const laura = screen.getByText('Laura Gómez').closest('li')!;
    expect(within(laura).getByText('1 de 3')).toBeTruthy();
    expect(within(screen.getByText('Felipe Gómez').closest('li')!).getByText('Sin agendar')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Solo a quienes les falta' }));
    expect(screen.queryByText('Paula Méndez')).toBeNull();
    expect(screen.getByText('Felipe Gómez')).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'Por día' }));
    expect(await screen.findAllByText(/^Sesión [123]$/)).not.toHaveLength(0);
  });

  it('otros roles no ven la entidad', async () => {
    const client = createMockClient({ db: sharedMockDb() });
    sharedMockDb().currentUserId = 'u-andres';
    await expect(client.entitySessions!()).rejects.toMatchObject({ status: 403 });
    sharedMockDb().currentUserId = 'u-sergio';
    await expect(client.entitySessions!({ entityId: 'otra' })).rejects.toMatchObject({ status: 403 });
    await waitFor(() => expect(true).toBe(true));
  });
});
