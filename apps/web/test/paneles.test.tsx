import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@servigov/contracts';
import { api } from '../src/api';
import { MOCK_LOGIN_CODE, resetMockData } from '../src/api/mock';
import { routes } from '../src/routes';

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetMockData();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
};

const loginAs = async (email: string) => {
  await api.authCode({ email });
  await api.authVerify({ email, codigo: MOCK_LOGIN_CODE });
  // Como al entrar por la pantalla de código: indicio de sesión para que se pregunte `authMe`.
  localStorage.setItem('sg.sesion', '1');
};

describe('D11 · tablero del líder', () => {
  it('muestra las consultas de la analítica con números y barras; los criterios débiles salen de la nota de la mentora', async () => {
    await loginAs('carlos.ruiz@tramites.example');
    // El equipo del programa abre en el tablero del programa; el de aprendizaje va en su pestaña.
    renderAt('/admin?vista=aprendizaje');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tablero de aprendizaje' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Aprendizaje' }).getAttribute('aria-current')).toBe('page');
    const criterios = screen.getByRole('region', { name: 'Criterios más débiles' });
    expect(within(criterios).getByText('Nota de la mentora')).toBeTruthy();
    expect(within(criterios).getByText(/La propuesta de la IA no cuenta/)).toBeTruthy();
    expect(within(criterios).getByText('Más débil')).toBeTruthy();
    expect(within(criterios).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getAllByText('Prácticas validadas').length).toBeGreaterThan(0);
    expect(screen.getByText('Certificados emitidos')).toBeTruthy();
    const rutas = screen.getByRole('table', { name: 'Avance por ruta' });
    expect(within(rutas).getByText('Atención a la ciudadanía · Nivel 1')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Revisión humana' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Certificados por mes' })).toBeTruthy();
  });

  it('un servidor no ve el tablero', async () => {
    await loginAs('laura.gomez@tramites.example');
    renderAt('/admin');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Criterios más débiles' })).toBeNull();
  });
});

describe('D13 · casos desde trámites', () => {
  const createDraft = async (user: ReturnType<typeof userEvent.setup>, buscar: string, ficha: RegExp) => {
    await user.click(await screen.findByRole('button', { name: 'Crear desde trámite' }));
    const dialog = await screen.findByRole('dialog', { name: 'Crear un caso desde un trámite' });
    await user.type(within(dialog).getByRole('searchbox', { name: 'Buscar trámite' }), buscar);
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    const radio = await within(dialog).findByRole('radio', { name: ficha });
    expect(within(radio.closest('label')!).getByText('Ejemplo')).toBeTruthy();
    await user.click(radio);
    await user.click(within(dialog).getByRole('button', { name: 'Crear borrador' }));
  };

  it('contenido crea un borrador con su fuente citada y lo aprueba', async () => {
    const user = userEvent.setup();
    await loginAs('diana.castro@tramites.example');
    const create = vi.spyOn(api, 'adminCaseFromTramite');
    renderAt('/admin/casos');
    // El caso sembrado viene de una ficha de ejemplo y se marca así.
    expect(await screen.findAllByText('Ejemplo')).not.toHaveLength(0);
    await createDraft(user, 'estratificación', /Certificado de estratificación/);

    const detail = await screen.findByRole('region', { name: /Consulta sobre certificado de estratificación/ });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ tramiteId: 'ejemplo-estratificacion' }));
    expect(within(detail).getByText('Borrador')).toBeTruthy();
    expect(within(detail).getByText('Ejemplo')).toBeTruthy();
    const fuente = within(detail).getByLabelText('Fuente citada');
    // Primero bogota.gov.co; la ficha SUIT (Croma) queda como apoyo.
    const links = within(fuente).getAllByRole('link');
    expect(links[0]!.getAttribute('href')).toMatch(/^https:\/\/bogota\.gov\.co\//);
    expect(within(fuente).getByText(/Apoyo: ficha SUIT «Certificado de estratificación socioeconómica» de Secretaría Distrital de Planeación/)).toBeTruthy();
    expect(within(detail).getByText(/Fuente: ficha SUIT/)).toBeTruthy();

    await user.click(within(detail).getByRole('button', { name: 'Aprobar' }));
    expect(await within(detail).findByText('Aprobado')).toBeTruthy();
    expect(within(detail).getByText(/Aprobado por Diana Castro/)).toBeTruthy();
    expect(within(detail).queryByRole('button', { name: 'Aprobar' })).toBeNull();
  });

  it('el líder puede proponer, pero el botón «Aprobar» solo existe para contenido', async () => {
    const user = userEvent.setup();
    await loginAs('carlos.ruiz@tramites.example');
    const approve = vi.spyOn(api, 'adminApproveCase');
    renderAt('/admin/casos');
    await createDraft(user, 'multas', /Acuerdo de pago de multas/);
    const detail = await screen.findByRole('region', { name: /Consulta sobre acuerdo de pago/ });
    expect(within(detail).getByText('Borrador')).toBeTruthy();
    expect(within(detail).getByText('Lo aprueba una persona con rol de contenido.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aprobar' })).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });

  it('la API simulada rechaza que otro rol apruebe', async () => {
    await loginAs('marta.pena@tramites.example');
    await expect(api.adminApproveCase!('caso-suit-ejemplo-predial')).rejects.toMatchObject({ status: 403 });
  });
});

describe('D14 · diseñar una ruta', () => {
  it('ordena unidades, marca obligatorias, fija el umbral y guarda; la ruta del servidor cambia', async () => {
    const user = userEvent.setup();
    await loginAs('carlos.ruiz@tramites.example');
    const update = vi.spyOn(api, 'adminUpdateRoute');
    renderAt('/admin/rutas');
    const guardar = await screen.findByRole('button', { name: 'Guardar ruta' });
    expect(guardar).toHaveProperty('disabled', true);

    await user.click(screen.getByRole('button', { name: 'Subir Conversaciones difíciles' }));
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Subir Conversaciones difíciles');
    await user.click(screen.getByRole('switch', { name: 'Cerrar con claridad es obligatoria' }));
    await user.click(screen.getByRole('radio', { name: '80' }));
    expect(screen.getByText(/El certificado exige las 3 obligatorias validadas por una persona con 80 o más/)).toBeTruthy();

    await user.click(guardar);
    expect(await screen.findByText(/Ruta guardada/)).toBeTruthy();
    expect(update).toHaveBeenCalledWith(
      'r-1',
      expect.objectContaining({
        umbral: 80,
        unidades: [
          { unitId: 'un-1', orden: 0, obligatoria: true },
          { unitId: 'un-2', orden: 1, obligatoria: true },
          { unitId: 'un-3', orden: 2, obligatoria: true },
          { unitId: 'un-5', orden: 3, obligatoria: false },
          { unitId: 'un-4', orden: 4, obligatoria: false },
        ],
      }),
    );
    expect(guardar).toHaveProperty('disabled', true);

    await loginAs('laura.gomez@tramites.example');
    const ruta = await api.myRoute();
    expect(ruta.ruta.umbral).toBe(80);
    expect(ruta.unidades.map((u) => u.unidad.id)).toEqual(['un-1', 'un-2', 'un-3', 'un-5', 'un-4']);
    expect(ruta.unidades.find((u) => u.unidad.id === 'un-4')?.obligatoria).toBe(false);
  });

  it('abre la ruta con GET /admin/routes (sin buscarla en el tablero) y explica el rechazo del PUT', async () => {
    const user = userEvent.setup();
    await loginAs('carlos.ruiz@tramites.example');
    const list = vi.spyOn(api, 'adminListRoutes');
    const dash = vi.spyOn(api, 'adminDashboard');
    vi.spyOn(api, 'adminUpdateRoute').mockRejectedValueOnce(new ApiError(400, 'unidades_incompletas', 'Faltan unidades de la ruta'));
    renderAt('/admin/rutas');
    await screen.findByRole('button', { name: 'Guardar ruta' });
    expect(list).toHaveBeenCalled();
    expect(dash).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: '80' }));
    await user.click(screen.getByRole('button', { name: 'Guardar ruta' }));
    expect(await screen.findByText('Faltan unidades de la ruta. Recarga la página para ver todas y guarda de nuevo.')).toBeTruthy();
  });

  it('la API simulada rechaza una ruta sin obligatorias o con unidades faltantes, como la API', async () => {
    await loginAs('carlos.ruiz@tramites.example');
    const { rutas } = await api.adminListRoutes!();
    const { unidades } = await api.adminGetRoute(rutas[0]!.id);
    await expect(api.adminUpdateRoute(rutas[0]!.id, { unidades: unidades.slice(1).map((u) => ({ ...u })) })).rejects.toMatchObject({ code: 'unidades_incompletas' });
    await expect(api.adminUpdateRoute(rutas[0]!.id, { unidades: unidades.map((u) => ({ ...u, obligatoria: false })) })).rejects.toMatchObject({
      code: 'sin_obligatorias',
    });
  });
});
