import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api';
import { MOCK_LOGIN_CODE, resetMockData, sharedMockDb } from '../src/api/mock';
import { leadText } from '../src/pages/public/Diagnostic';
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
    expect(await screen.findByRole('heading', { level: 1, name: /Te sugerimos 4 de 5 unidades/ })).toBeTruthy();
    expect(screen.getByText('Sugerida · tu mentora la confirmará')).toBeTruthy();
    expect(screen.getByText('Sugerida para saltar')).toBeTruthy();
    expect(screen.getAllByText('Lo mostraste').length).toBeGreaterThan(0);
    expect(screen.queryByText('Lo dominas')).toBeNull();
    // Con todo mostrado la frase no promete «lo que te falta».
    expect(screen.queryByText(/lo que te falta/)).toBeNull();
    expect(screen.queryByText(/\d+\s*\/\s*100|puntaje|nota final/i)).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Empezar mi ruta' }));
    expect(router.state.location.pathname).toBe('/app');
  }, 20_000);

  it('la frase del resultado sale de fortalezas y focos sin contradecirse', () => {
    expect(leadText(['empatía', 'claridad', 'información correcta', 'cierre'], [])).toBe('Ya muestras lo básico; tu mentora revisa el resto.');
    expect(leadText(['empatía'], ['cierre', 'claridad'])).toBe('Ya muestras empatía. Vamos a reforzar cierre y claridad.');
    expect(leadText([], ['cierre'])).toBe('Vamos a reforzar cierre.');
  });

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

describe('M11 · video', () => {
  it('cuenta la lección dentro de su unidad', async () => {
    renderAt('/app/leccion/l-5');
    expect(await screen.findByText('Lección 1 de 4')).toBeTruthy();
    // Ya la había completado antes: puede seguir con Sofía (la clase es la siguiente).
    expect((screen.getByRole('button', { name: 'Seguir con Sofía' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('«Seguir» espera al final del video o a que la persona lo salte, no a la pausa', async () => {
    const user = userEvent.setup();
    renderAt('/app/leccion/l-14');
    expect(await screen.findByText('Lección 1 de 2')).toBeTruthy();
    // H-09: el avance del video es un control con teclado (no una barra decorativa).
    const seek = screen.getByRole('slider', { name: 'Avance del video' });
    expect(seek.getAttribute('aria-valuetext')).toMatch(/^0:00 de /);
    const waitBtn = screen.getByRole('button', { name: 'Mira el video para seguir' }) as HTMLButtonElement;
    expect(waitBtn.disabled).toBe(true);
    // Contestar la pausa a mitad del video no habilita seguir.
    await user.click(screen.getByRole('button', { name: /La frase clave/ }));
    const pausa = await screen.findByRole('dialog');
    await user.click(within(pausa).getByRole('button', { name: /Bajo el tono/ }));
    await screen.findByText(/Sofía \(IA\):/);
    expect((screen.getByRole('button', { name: 'Mira el video para seguir' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Saltar el video' }));
    expect((screen.getByRole('button', { name: 'Seguir' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('M13/D04 · clase en vivo', () => {
  it('tiene colgar, pastilla «En vivo» y pasos con estado', async () => {
    renderAt('/app/clase?modo=voz');
    const colgar = await screen.findByRole('link', { name: 'Salir de la clase' });
    expect(colgar.getAttribute('href')).toBe('/app');
    expect(document.querySelector('.call__live')?.textContent).toBe('En vivo');
    const pasos = screen.getByRole('list', { name: 'Pasos de la clase' });
    const ahora = within(pasos).getAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step');
    expect(ahora).toHaveLength(1);
    expect(within(ahora[0]!).getByText('Ahora')).toBeTruthy();
  });
});

describe('M14 · quiz con Sofía', () => {
  it('la API califica cada respuesta (sin exponer la correcta) y al final muestra el resultado', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app/leccion/l-7');
    expect(await screen.findByText(/no afectan tu certificado/)).toBeTruthy();
    expect(screen.getByText('Pregunta 1 de 3')).toBeTruthy();
    // Primera: la buena. Las otras dos: una errada.
    expect(screen.getByRole('progressbar', { name: 'Preguntas respondidas' }).getAttribute('aria-valuenow')).toBe('0');
    await user.click(screen.getByRole('button', { name: /Lamento que le haya pasado dos veces/ }));
    expect(await screen.findByText(/Correcto\. Nombras lo que le pasó/)).toBeTruthy();
    // H-08: la opción elegida queda marcada y la barra avanza.
    const elegida = screen.getByRole('button', { name: /Lamento que le haya pasado dos veces/, pressed: true });
    expect(elegida.className).toMatch(/opt--ok/);
    expect(screen.getByRole('progressbar', { name: 'Preguntas respondidas' }).getAttribute('aria-valuenow')).toBe('1');
    await user.click(screen.getByRole('button', { name: 'Siguiente pregunta' }));
    await user.click(await screen.findByRole('button', { name: /Ofrecer una solución concreta/ }));
    await user.click(await screen.findByRole('button', { name: 'Siguiente pregunta' }));
    await user.click(await screen.findByRole('button', { name: /Dar un plazo aproximado/ }));
    expect(await screen.findByText(/Mejor dile qué vas a averiguar/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/2 de 3/);
    expect(screen.getByRole('button', { name: 'Practicar en vivo por voz' })).toBeTruthy();
  });
});

const loginAs = async (email: string) => {
  await api.authCode({ email });
  await api.authVerify({ email, codigo: MOCK_LOGIN_CODE });
  // Como al entrar por la pantalla de código: indicio de sesión para que se pregunte `authMe`.
  localStorage.setItem('sg.sesion', '1');
};

describe('M22/D08 · certificado y verificación', () => {
  it('abrir la pantalla solo consulta: sin unidades validadas muestra qué falta y no emite', async () => {
    const issue = vi.spyOn(api, 'issueCertificate');
    renderAt('/app/certificado');
    expect(await screen.findByText('Aún no puedes recibir el certificado')).toBeTruthy();
    expect(screen.getByText(/Faltan unidades con una práctica validada/)).toBeTruthy();
    const falta = screen.getByRole('list');
    expect(within(falta).getByText('Empatía en ventanilla')).toBeTruthy();
    expect(within(falta).getByText('Cerrar con claridad')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Solicitar certificado' })).toBeNull();
    expect(issue).not.toHaveBeenCalled();
    expect(screen.queryByText(/Código de verificación/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Agregar a mi hoja de vida' })).toBeNull();
    expect(screen.queryByText(/Felicitaciones/)).toBeNull();
  });

  it('con la ruta validada, el certificado se emite solo al tocar «Solicitar certificado»', async () => {
    const user = userEvent.setup();
    await loginAs('andrea.rincon@tramites.example');
    sharedMockDb().certificates.delete('u-andrea');
    const issue = vi.spyOn(api, 'issueCertificate');
    renderAt('/app/certificado');
    const pedir = await screen.findByRole('button', { name: 'Solicitar certificado' });
    expect(screen.getByText('Tu ruta está lista para certificar')).toBeTruthy();
    expect(issue).not.toHaveBeenCalled();
    await user.click(pedir);
    expect(await screen.findByText('Código de verificación')).toBeTruthy();
    expect(issue).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Agregar a mi hoja de vida' })).toBeTruthy();
  });

  it('un certificado ya emitido se muestra al abrir, sin volver a pedirlo', async () => {
    await loginAs('andrea.rincon@tramites.example');
    const issue = vi.spyOn(api, 'issueCertificate');
    renderAt('/app/certificado');
    expect(await screen.findByText('SG-7Q2K-AR41')).toBeTruthy();
    expect(issue).not.toHaveBeenCalled();
    // H-07: cabecera oscura de felicitación solo con el certificado emitido.
    expect(screen.getByRole('heading', { level: 2, name: 'Ganaste tu certificado' })).toBeTruthy();
    expect(screen.getByText('¡Felicitaciones, Andrea!')).toBeTruthy();
  });

  it('D09 marca la hoja de vida pública como «Según la entidad» (H-10)', async () => {
    await loginAs('andrea.rincon@tramites.example');
    renderAt('/app/certificado/hoja-de-vida');
    const fila = (await screen.findByRole('switch', { name: 'Hoja de vida del servidor público' })).closest('li')!;
    expect(within(fila).getByText('Según la entidad')).toBeTruthy();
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
