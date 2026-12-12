import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMockData } from '../src/api/mock';
import { routes } from '../src/routes';
import { crearVozSimulada, VozProvider, type CrearVoz } from '../src/voz';

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetMockData();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderAt = (path: string, crear?: CrearVoz) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const app = <RouterProvider router={router} />;
  render(crear ? <VozProvider crear={crear}>{app}</VozProvider> : app);
  return router;
};

const micNegado: CrearVoz = (o) => crearVozSimulada({ ...o, permiso: 'negado' });

describe('M07–M09 · diagnóstico hasta la ruta sugerida', () => {
  it('responde los 3 casos (voz y escrito) y ve la ruta sugerida, sin notas', async () => {
    const user = userEvent.setup({ delay: null });
    const router = renderAt('/bienvenida/diagnostico');
    expect(await screen.findByRole('heading', { level: 1, name: 'No te vamos a enseñar lo que ya sabes' })).toBeTruthy();
    expect(screen.getByText(/simulaciones con IA/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Empezar por voz/ }));

    // M08: caso 1 por voz (simulada), con la salida a escribir siempre visible.
    expect(await screen.findByRole('heading', { name: /Caso 1 de 3/ })).toBeTruthy();
    const log = screen.getByRole('log', { name: 'Transcripción en vivo' });
    expect(within(log).getAllByText('IA').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Responder escribiendo/ })).toBeTruthy();
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByRole('button', { name: 'Hablar' }));
      await user.click(await screen.findByRole('button', { name: 'Enviar lo que dije' }));
      await screen.findByRole('button', { name: 'Hablar' });
    }
    expect(await screen.findByRole('heading', { name: /Caso 2 de 3/ })).toBeTruthy();

    // Casos 2 y 3 escribiendo.
    await user.click(screen.getByRole('button', { name: /Responder escribiendo/ }));
    const answers = [
      'Lo entiendo, don Jairo. Le explico paso a paso cómo radicar por teléfono.',
      'Le doy un número para seguimiento. ¿Le quedó claro?',
      'Lamento el susto. Primero le explico cómo descargar el recibo.',
      'Le piden el número del predio. Lo confirmo y le escribo hoy.',
    ];
    for (const a of answers) {
      const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Tu respuesta' });
      await user.type(input, `${a}{Enter}`);
      // Al cerrar el último caso el campo se va y aparece «Ver mi ruta».
      if (a !== answers.at(-1)) await waitFor(() => expect(input.value).toBe(''));
    }
    await user.click(await screen.findByRole('button', { name: 'Ver mi ruta personalizada' }));

    // M09: ruta sugerida que confirma la mentora; fortalezas y focos, nunca un número.
    expect(await screen.findByRole('heading', { level: 1, name: /De 5 unidades pasas a 4/ })).toBeTruthy();
    expect(screen.getByText('Sugerida · tu mentora la confirmará')).toBeTruthy();
    expect(screen.getByText('Sugerida para saltar')).toBeTruthy();
    expect(screen.getAllByText('Lo dominas').length).toBeGreaterThan(0);
    expect(screen.queryByText(/\d+\s*\/\s*100|puntaje|nota final/i)).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Empezar mi ruta' }));
    expect(router.state.location.pathname).toBe('/app');
  }, 20_000);

  it('si se niega el micrófono, el diagnóstico sigue por chat', async () => {
    const user = userEvent.setup();
    renderAt('/bienvenida/diagnostico', micNegado);
    await user.click(await screen.findByRole('button', { name: /Empezar por voz/ }));
    await user.click(await screen.findByRole('button', { name: 'Hablar' }));
    expect(await screen.findByText(/No diste permiso al micrófono/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hablar' })).toBeNull();
  });
});

describe('M14 · quiz con Sofía', () => {
  it('la API califica cada respuesta (sin exponer la correcta) y al final muestra el resultado', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app/leccion/l-7');
    expect(await screen.findByText(/no afectan tu certificado/)).toBeTruthy();
    expect(screen.getByText('Pregunta 1 de 3')).toBeTruthy();
    // Primera: la buena. Las otras dos: una errada.
    await user.click(screen.getByRole('button', { name: /Lamento que le haya pasado dos veces/ }));
    expect(await screen.findByText(/Correcto\. Nombras lo que le pasó/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Siguiente pregunta' }));
    await user.click(await screen.findByRole('button', { name: /Ofrecer una solución concreta/ }));
    await user.click(await screen.findByRole('button', { name: 'Siguiente pregunta' }));
    await user.click(await screen.findByRole('button', { name: /Dar un plazo aproximado/ }));
    expect(await screen.findByText(/Mejor dile qué vas a averiguar/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/2 de 3/);
    expect(screen.getByRole('button', { name: 'Practicar en vivo por voz' })).toBeTruthy();
  });
});

describe('M22/D08 · certificado y verificación', () => {
  it('sin unidades validadas la API responde 409 y se muestra qué falta, sin certificado', async () => {
    renderAt('/app/certificado');
    expect(await screen.findByText('Aún no puedes recibir el certificado')).toBeTruthy();
    expect(screen.getByText(/Faltan unidades con una práctica validada/)).toBeTruthy();
    const falta = screen.getByRole('list');
    expect(within(falta).getByText('Empatía en ventanilla')).toBeTruthy();
    expect(within(falta).getByText('Cerrar con claridad')).toBeTruthy();
    expect(screen.queryByText(/Código de verificación/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Agregar a mi hoja de vida' })).toBeNull();
  });

  it('la verificación pública muestra solo nombre, ruta, entidad y fecha; un código falso no existe', async () => {
    renderAt('/verificar/SG-7Q2K-AR41');
    expect(await screen.findByRole('heading', { name: 'Certificado válido' })).toBeTruthy();
    expect(screen.getByText('Andrea Rincón')).toBeTruthy();
    expect(screen.getByText('Atención a la ciudadanía · Nivel 1')).toBeTruthy();
    cleanup();
    renderAt('/verificar/SG-0000-0000');
    expect(await screen.findByRole('heading', { name: 'No encontramos ese certificado' })).toBeTruthy();
  });
});

describe('M17/M18 · práctica por voz', () => {
  it('sin permiso de micrófono la llamada pasa al chat con el motivo y la misma conversación', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app/practica/l-8?modo=voz', micNegado);
    expect(await screen.findByText(/Al otro lado no hay una persona real/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Contestar la llamada' }));
    await user.click(await screen.findByRole('button', { name: 'Hablar' }));
    expect(await screen.findByText(/No diste permiso al micrófono/)).toBeTruthy();
    const log = screen.getByRole('log', { name: 'Conversación' });
    expect(within(log).getByText(/segunda vez que me cambian la cita/)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Tu respuesta' })).toBeTruthy();
  });
});
