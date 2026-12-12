import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import { MOCK_LOGIN_CODE, resetMockData } from '../src/api/mock';
import { routes } from '../src/routes';
import { vigencia } from '../src/lib/vigencia';

/* Programa «Cuidadores de la Confianza» · gestión: tablero, reportes, actividades y menú por rol. */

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
  localStorage.setItem('sg.sesion', '1');
};
const CARLOS = 'carlos.ruiz@tramites.example';
const DIANA = 'diana.castro@tramites.example';
const CAMILA = 'camila.ortiz@tramites.example';
const SERGIO = 'sergio.lozano@tramites.example';

describe('tablero del programa', () => {
  it('el equipo del programa ve las 61 entidades frente a la meta, ordena y filtra por estado', async () => {
    const user = userEvent.setup();
    await loginAs(CARLOS);
    renderAt('/admin');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tablero del programa' })).toBeTruthy();
    expect(screen.getByText('Datos de ejemplo')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Programa' }).getAttribute('aria-current')).toBe('page');
    for (const k of ['Acceso', 'Uso', 'Recurrencia', 'Satisfacción']) expect(screen.getAllByText(k).length).toBeGreaterThan(0);
    expect(screen.getByText(/Graduados vigentes · meta/)).toBeTruthy();

    const table = await screen.findByRole('table', { name: /Entidades frente a la meta anual/ });
    expect(within(table).getAllByRole('row')).toHaveLength(62);

    // Ordenar por nombre: el encabezado anuncia el orden y el foco se queda en el botón.
    const byName = within(table).getByRole('button', { name: 'Entidad' });
    await user.click(byName);
    expect(byName.closest('th')!.getAttribute('aria-sort')).toBe('ascending');
    expect(document.activeElement).toBe(byName);
    const names = within(table)
      .getAllByRole('rowheader')
      .map((th) => th.querySelector('b')!.textContent!);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'es')));

    const chip = screen.getByRole('radio', { name: /^Rezagadas · \d+$/ });
    const n = Number(chip.textContent!.split('·')[1]);
    await user.click(chip);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(n);
    for (const r of rows) expect(within(r).getByText('Rezagada')).toBeTruthy();

    expect(screen.getByRole('region', { name: 'Habilidades por nivel' })).toBeTruthy();
    expect(screen.getByRole('region', { name: /Apoyo en vivo/ })).toBeTruthy();
    expect(screen.getByRole('region', { name: /Reportes/ })).toBeTruthy();
  });

  it('el enlace ve solo su entidad y su menú (sin reportes ni casos)', async () => {
    await loginAs(SERGIO);
    renderAt('/admin');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tablero de tu entidad' })).toBeTruthy();
    const table = await screen.findByRole('table', { name: /Tu entidad/ });
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(within(table).getByText('Secretaría Distrital de Trámites (ficticia)')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Aprendizaje' })).toBeNull();
    const menus = screen.getAllByRole('navigation').filter((n) => within(n).queryByRole('link', { name: /Tablero/ }));
    const labels = within(menus[0]!).getAllByRole('link').map((a) => a.textContent);
    expect(labels).toEqual(expect.arrayContaining(['Tablero', 'Actividades', 'Servidores']));
    expect(labels).not.toContain('Reportes');
    expect(labels).not.toContain('Casos');
  });

  it('la API simulada no le da el tablero del programa a una mentora', async () => {
    await loginAs('marta.pena@tramites.example');
    await expect(api.programDashboard!()).rejects.toMatchObject({ status: 403 });
  });
});

describe('bandeja de reportes', () => {
  it('contenido abre la bandeja desde /admin; riesgo primero, sugerencia rotulada y autor solo si lo autorizó', async () => {
    const user = userEvent.setup();
    await loginAs(DIANA);
    const router = renderAt('/admin');
    expect(await screen.findByRole('heading', { level: 1, name: 'Reportes «me pasó esto»' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/admin/reportes');
    const list = await screen.findByRole('region', { name: 'Reportes' });
    const items = within(list).getAllByRole('listitem');
    expect(within(items[0]!).getByText('Riesgo')).toBeTruthy();
    expect(within(items[1]!).getByText('Riesgo')).toBeTruthy();

    const detail = screen.getByRole('region', { name: 'Ciudadano agresivo' });
    expect(within(detail).getByText('Anónimo')).toBeTruthy();
    expect(within(detail).getByRole('region', { name: 'Sugerencia de IA' })).toBeTruthy();

    await user.click(within(list).getByRole('button', { name: /Trámite confuso/ }));
    const d2 = screen.getByRole('region', { name: 'Trámite confuso' });
    expect(within(d2).getByText('Laura Gómez')).toBeTruthy();

    // Responder exige texto.
    await user.click(within(d2).getByRole('button', { name: 'Responder' }));
    await user.click(within(d2).getByRole('button', { name: 'Enviar respuesta' }));
    expect(within(d2).getByText('Escribe la respuesta.')).toBeTruthy();
    await user.type(within(d2).getByRole('textbox', { name: 'Respuesta' }), 'Gracias: ya lo revisamos con la entidad.');
    await user.click(within(d2).getByRole('button', { name: 'Enviar respuesta' }));
    expect(await screen.findByText('Respuesta enviada.')).toBeTruthy();
    expect(within(list).queryByRole('button', { name: /Trámite confuso/ })).toBeNull();
  });

  it('«Convertir en caso» crea el borrador y lo abre en Lecciones y casos', async () => {
    const user = userEvent.setup();
    await loginAs(DIANA);
    const router = renderAt('/admin/reportes');
    const detail = await screen.findByRole('region', { name: 'Ciudadano agresivo' });
    await user.click(within(detail).getByRole('button', { name: 'Convertir en caso' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/casos'));
    const caso = await screen.findByRole('region', { name: /Amenaza a la servidora/ });
    expect(within(caso).getByText('Borrador')).toBeTruthy();
    expect(within(caso).getByText(/Origen: reporte/)).toBeTruthy();
    expect(within(within(caso).getByLabelText('Fuente citada')).getAllByRole('link')[0]!.getAttribute('href')).toMatch(/bogota\.gov\.co/);
  });

  it('un servidor no puede leer la bandeja', async () => {
    await loginAs('laura.gomez@tramites.example');
    await expect(api.contentReports!()).rejects.toMatchObject({ status: 403 });
  });
});

describe('actividades de la entidad', () => {
  it('el enlace escribe la idea, recibe la propuesta de IA, la edita y la envía; ve el motivo de una rechazada', async () => {
    const user = userEvent.setup();
    await loginAs(SERGIO);
    const propose = vi.spyOn(api, 'proposeActivity');
    renderAt('/admin/actividades');
    expect(await screen.findByRole('heading', { level: 1, name: 'Actividades de tu entidad' })).toBeTruthy();
    expect(await screen.findByText(/Cuatro horas sacan a la gente del servicio/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Armar con IA' }));
    expect(screen.getByText('Escribe la idea en pocas palabras.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'lunes al parque con gestores' }));
    await user.click(screen.getByRole('button', { name: 'Armar con IA' }));
    expect(propose).toHaveBeenCalledWith({ idea: 'lunes al parque con gestores' });

    const editor = await screen.findByRole('region', { name: 'Revisa la propuesta' });
    expect(within(editor).getByText('Propuesta de IA')).toBeTruthy();
    const lugar = within(editor).getByRole('textbox', { name: 'Lugar' }) as HTMLInputElement;
    expect(lugar.value).toMatch(/Parque/);
    const titulo = within(editor).getByRole('textbox', { name: 'Título' });
    await user.clear(titulo);
    await user.type(titulo, 'Parque con gestores');
    await user.click(within(editor).getByRole('button', { name: 'Enviar a revisión' }));

    const mias = await screen.findByRole('region', { name: 'Tus actividades' });
    const row = (await within(mias).findByText('Parque con gestores')).closest('li')!;
    expect(within(row).getByText('En revisión')).toBeTruthy();
  });

  it('contenido revisa: no puede aprobar lo suyo y rechazar exige motivo', async () => {
    const user = userEvent.setup();
    await loginAs(DIANA);
    renderAt('/admin/actividades');
    const list = await screen.findByRole('region', { name: /Por revisar/ });
    await user.click(within(list).getByRole('button', { name: /Repaso relámpago/ }));
    const mine = screen.getByRole('region', { name: /Repaso relámpago/ });
    expect(within(mine).queryByRole('button', { name: 'Aprobar' })).toBeNull();
    expect(within(mine).getByText(/La propusiste tú/)).toBeTruthy();
    await expect(api.reviewActivity!('act-5', { decision: 'aprueba' })).rejects.toMatchObject({ code: 'mismo_autor' });

    await user.click(within(list).getByRole('button', { name: /Simulacro de fila larga/ }));
    const other = screen.getByRole('region', { name: 'Simulacro de fila larga' });
    expect(within(other).getByRole('button', { name: 'Aprobar' })).toBeTruthy();
    await user.click(within(other).getByRole('button', { name: 'Rechazar' }));
    await user.click(within(other).getByRole('button', { name: 'Rechazar con motivo' }));
    expect(within(other).getByText('El motivo es obligatorio.')).toBeTruthy();
    await user.type(within(other).getByRole('textbox', { name: 'Motivo del rechazo' }), 'Falta la hora.');
    await user.click(within(other).getByRole('button', { name: 'Rechazar con motivo' }));
    expect(await screen.findByText('Rechazada. La entidad ve el motivo.')).toBeTruthy();
    expect(within(list).queryByRole('button', { name: /Simulacro de fila larga/ })).toBeNull();
  });

  it('otra persona de contenido aprueba lo que propuso la primera', async () => {
    const user = userEvent.setup();
    await loginAs(CAMILA);
    renderAt('/admin/actividades');
    const list = await screen.findByRole('region', { name: /Por revisar/ });
    await user.click(within(list).getByRole('button', { name: /Repaso relámpago/ }));
    await user.click(within(screen.getByRole('region', { name: /Repaso relámpago/ })).getByRole('button', { name: 'Aprobar' }));
    expect(await screen.findByText('Actividad aprobada. La entidad ya la ve.')).toBeTruthy();
  });
});

describe('vigencia del certificado', () => {
  it('«Vigente hasta…» dentro de los 12 meses y «Vencido» después', () => {
    const emitido = new Date(2026, 0, 15).toISOString();
    expect(vigencia({ emitidoEn: emitido }, Date.parse(new Date(2026, 5, 1).toISOString())).texto).toMatch(/^Vigente hasta 15 de enero de 2027$/);
    expect(vigencia({ emitidoEn: emitido }, Date.parse(new Date(2027, 1, 1).toISOString())).texto).toBe('Vencido');
    expect(vigencia({ emitidoEn: emitido, venceEn: emitido, vigente: true }).vigente).toBe(true);
  });

  it('la verificación pública muestra la vigencia', async () => {
    renderAt('/verificar/SG-7Q2K-AR41');
    expect(await screen.findByText(/^Vigente hasta /)).toBeTruthy();
  });
});

describe('métricas del reto en el tablero', () => {
  it('el equipo del programa ve acceso, uso, recurrencia, satisfacción y recertificación con la lista de entidades', async () => {
    await loginAs(CARLOS);
    renderAt('/admin');
    const seccion = await screen.findByRole('region', { name: 'Métricas del reto' });
    for (const k of ['Acceso', 'Uso semanal', 'Recurrencia', 'Satisfechos (4 o 5)']) expect(await within(seccion).findByText(k)).toBeTruthy();
    const recert = await within(seccion).findByRole('region', { name: /Recertificación anual/ });
    expect(within(recert).getAllByText(/por vencer/).length).toBeGreaterThan(0);
    expect(within(recert).getByRole('list', { name: /por vencer o vencidos/ }).querySelectorAll('li').length).toBeGreaterThan(0);
  });

  it('el enlace ve solo los totales de su entidad (sin la lista de entidades)', async () => {
    await loginAs(SERGIO);
    renderAt('/admin');
    const seccion = await screen.findByRole('region', { name: 'Métricas del reto' });
    expect(await within(seccion).findByRole('region', { name: /Recertificación anual/ })).toBeTruthy();
    expect(within(seccion).queryByRole('list', { name: /por vencer o vencidos/ })).toBeNull();
  });

  it('la API simulada no entrega las métricas a una mentora', async () => {
    await loginAs('marta.pena@tramites.example');
    await expect(api.programMetrics!()).rejects.toMatchObject({ status: 403 });
  });
});
