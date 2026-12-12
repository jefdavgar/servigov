import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@servigov/contracts';
import { api } from '../src/api';
import { createMockClient, resetMockData, sharedMockDb } from '../src/api/mock';
import { createDb, DEMO_CERT_USER_ID } from '../src/api/mock/data';
import { dayKey, racha, taparDatos } from '../src/api/mock/programa-servidor';
import { APOYO_RESPALDO } from '../src/lib/apoyoContenido';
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

describe('mock del programa (servidor)', () => {
  it('racha en días hábiles: el domingo y los festivos no la rompen', () => {
    // Sábado 5, lunes 7, (martes 8 festivo), miércoles 9 de diciembre de 2026.
    const dias = new Set(['2026-12-05', '2026-12-07', '2026-12-09']);
    const r = racha(dias, 0, new Date('2026-12-10T10:00:00'));
    expect(r.dias).toBe(3);
    expect(r.hoyHecho).toBe(false);
    dias.add(dayKey(new Date('2026-12-10T10:00:00')));
    expect(racha(dias, 0, new Date('2026-12-10T10:00:00'))).toMatchObject({ dias: 4, hoyHecho: true, mejor: 4 });
    // Un día hábil sin práctica sí la rompe.
    expect(racha(new Set(['2026-12-04']), 0, new Date('2026-12-09T10:00:00')).dias).toBe(0);
  });

  it('tapa cédulas, teléfonos, correos y nombres con trato antes de guardar', () => {
    const t = taparDatos('Don Pedro Gómez, cédula 1.023.456.789, cel 310 555 1234, correo pedro@mail.com');
    expect(t).not.toMatch(/Pedro|1\.023|310 555|@mail/);
    expect(t.match(/\[dato tapado\]/g)?.length).toBe(4);
  });

  it('progreso, repaso con XP y racha, reporte con XP una vez al día y asistencia sin duplicar', async () => {
    const client = createMockClient({ db: createDb() });
    const p = await client.myProgress!();
    expect(p).toMatchObject({ xp: 320, nivelGeneral: { nivel: 3, xpSiguiente: 450 }, racha: { dias: 5, hoyHecho: false }, insignia: null });
    expect(p.habilidades.map((h) => h.habilidad)).toEqual(['tecnica', 'socioemocional', 'estrategica']);
    const rep = p.repasosHoy[0]!;
    const res = await client.answerRepaso!(rep.id, { respuestas: rep.preguntas.map((q) => ({ preguntaId: q.id, opcion: 1 })) });
    expect(res).toMatchObject({ aciertos: 2, total: 3, xpGanada: 10, racha: { dias: 6, hoyHecho: true } });
    await expect(client.answerRepaso!(rep.id, { respuestas: [{ preguntaId: 'x', opcion: 0 }] })).rejects.toMatchObject({ status: 404 });

    await client.createReport!({ texto: 'Una ciudadana con cédula 52.123.456 gritó en la fila.', mostrarNombre: false });
    await client.createReport!({ texto: 'Otra vez se cayó el sistema de turnos.', canal: 'presencial', puntoId: 'p-cad' });
    const mios = (await client.myReports!()).reportes;
    expect(mios[0]!.texto).not.toContain('52.123');
    expect(mios[0]!.autor).toBeNull();
    const after = await client.myProgress!();
    expect(after.xp).toBe(320 + 10 + 5);
    await expect(client.createReport!({ texto: 'corto' })).rejects.toMatchObject({ code: 'datos_invalidos' });

    const act = (await client.myActivities!()).actividades[0]!;
    expect((await client.myActivities!()).actividades.every((a) => a.estado === 'aprobada')).toBe(true);
    const once = await client.attendActivity!(act.id);
    const twice = await client.attendActivity!(act.id);
    expect(twice.actividad.asistentes).toBe(once.actividad.asistentes);
    expect((await client.myProgress!()).xp).toBe(335 + 15);
  });

  it('recordatorio solo entre 07:00 y 16:30; sesiones y calificación', async () => {
    const client = createMockClient({ db: createDb() });
    await expect(client.updateReminder!({ activo: true, hora: '17:00', canal: 'app', dias: [1] })).rejects.toMatchObject({ code: 'datos_invalidos' });
    expect(await client.updateReminder!({ activo: true, hora: '16:30', canal: 'correo', dias: [6, 1] })).toEqual({ activo: true, hora: '16:30', canal: 'correo', dias: [1, 6] });
    await client.startSession!({ sesionId: 's-1', tipo: 'repaso', dispositivo: 'movil' });
    await expect(client.rateSession!('s-1', { puntaje: 5 })).resolves.toEqual({ ok: true });
    await expect(client.rateSession!('s-x', { puntaje: 5 })).rejects.toMatchObject({ status: 404 });
    await expect(client.apoyoUso!({ ejercicio: 'respiracion', completado: true, ayudo: 3 })).resolves.toEqual({ ok: true });
  });

  it('la insignia solo existe con certificado y vence a los 12 meses', async () => {
    const db = createDb();
    db.currentUserId = DEMO_CERT_USER_ID;
    const p = await createMockClient({ db }).myProgress!();
    const cert = db.certificates.get(DEMO_CERT_USER_ID)!;
    const vence = new Date(cert.emitidoEn);
    vence.setMonth(vence.getMonth() + 12);
    expect(p.insignia).toMatchObject({ nombre: 'Cuidador de la Confianza', vigente: true, venceEn: vence.toISOString() });
  });
});

describe('apoyo en vivo «Tengo un ciudadano exaltado»', () => {
  it('a un toque desde /app; ejercicio que se salta, pasos, pedir ayuda y ¿te sirvió?', async () => {
    const user = userEvent.setup({ delay: null });
    const uso = vi.spyOn(api, 'apoyoUso');
    const router = renderAt('/app/avance');
    await screen.findByRole('heading', { level: 1, name: 'Mi avance' });
    const botones = screen.getAllByRole('link', { name: /Tengo un ciudadano exaltado/i });
    expect(botones.length).toBe(2); // barra superior (computador) y fijo (teléfono)
    await user.click(botones[1]!);
    expect(router.state.location.pathname).toBe('/app/apoyo');
    expect(await screen.findByRole('heading', { level: 1, name: 'Primero tú' })).toBeTruthy();
    expect(screen.getByText(APOYO_RESPALDO.aviso)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Tengo un ciudadano exaltado/i })).toBeNull();

    await user.click(screen.getByRole('button', { name: /Respirar/ }));
    expect(await screen.findByText('Inhala')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Saltar' }));
    const pasos = APOYO_RESPALDO.desescalar;
    expect(await screen.findByRole('heading', { level: 1, name: pasos[0]!.titulo })).toBeTruthy();
    expect(screen.getByText(`«${pasos[0]!.frases[0]}»`)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Pedir ayuda/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pide ayuda' })).toBeTruthy();
    expect(screen.getByText(APOYO_RESPALDO.pedirAyuda[0]!)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Ya pasó' }));
    expect(await screen.findByRole('heading', { level: 1, name: '¿Te sirvió?' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Sí' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Lo hiciste bien' })).toBeTruthy();
    expect(uso).toHaveBeenCalledWith({ ejercicio: 'respiracion', completado: true, ayudo: 3 });
    expect(within(screen.getByRole('main')).getByRole('link', { name: /Me pasó esto/ }).getAttribute('href')).toBe('/app/reportar');
    expect(screen.getByRole('link', { name: 'Volver' }).getAttribute('href')).toBe('/app/avance');
  });

  it('sin red abre al instante con la copia guardada y guarda el uso para después', async () => {
    const user = userEvent.setup({ delay: null });
    const guardado = { ...APOYO_RESPALDO, aviso: 'Aviso guardado de la última visita.' };
    localStorage.setItem('sg.apoyo.v1', JSON.stringify(guardado));
    vi.spyOn(api, 'apoyoContent').mockRejectedValue(new ApiError(0, 'error_red', 'sin red'));
    vi.spyOn(api, 'apoyoUso').mockRejectedValue(new ApiError(0, 'error_red', 'sin red'));
    renderAt('/app/apoyo');
    expect(screen.getByText('Aviso guardado de la última visita.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Salir del apoyo' }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem('sg.apoyo.uso') ?? '[]')).toEqual([{ ejercicio: null, completado: false, ayudo: null }]));
  });
});

describe('progreso en la ruta y el avance', () => {
  it('chips de nivel, XP y racha; repaso de un toque; habilidades con dominio y unidades dominadas', async () => {
    const user = userEvent.setup({ delay: null });
    const sesion = vi.spyOn(api, 'startSession');
    renderAt('/app');
    const chips = await screen.findByRole('list', { name: 'Tu progreso' });
    expect(within(chips).getByText('Nivel 3')).toBeTruthy();
    expect(within(chips).getByText('320 XP')).toBeTruthy();
    expect(within(chips).getByText('5 días')).toBeTruthy();
    // Una pestaña por habilidad con su dominio; abre en la de la unidad en curso.
    expect(screen.getByRole('tab', { name: /^Técnicas: / })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^Socioemocionales: / })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^Estratégicas: / })).toBeTruthy();
    expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
    expect(screen.getByText('Intermedio')).toBeTruthy();

    const repaso = screen.getByRole('region', { name: 'Repaso de hoy: Escucha activa' });
    for (let i = 0; i < 3; i++) {
      const opts = within(within(repaso).getByRole('group', { name: 'Opciones' })).getAllByRole('button');
      await user.click(opts[1]!);
    }
    expect(await within(repaso).findByText('+10 XP')).toBeTruthy();
    expect(sesion).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'repaso', refId: 'rep-un-1' }));
    await waitFor(() => expect(within(chips).getByText('330 XP')).toBeTruthy());
    expect(within(chips).getByText('6 días')).toBeTruthy();
    // Calificación opcional de 1 a 5 caritas al cerrar.
    const rate = vi.spyOn(api, 'rateSession');
    await user.click(within(repaso).getByRole('radio', { name: 'Muy bien' }));
    expect(rate).toHaveBeenCalledWith(expect.any(String), { puntaje: 5 });
    expect(within(repaso).getByText('¡Gracias!')).toBeTruthy();
  });

  it('la ruta es visual: pasos de la unidad con íconos y un camino con «Empieza aquí»', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app');
    const pasos = await screen.findByRole('list', { name: 'Pasos de la unidad' });
    expect(within(pasos).getAllByRole('listitem').filter((li) => li.getAttribute('aria-current') === 'step')).toHaveLength(1);
    expect(screen.getAllByText('Empieza aquí').length).toBeGreaterThan(0);
    // Cambiar de habilidad muestra otro camino y deja una sola pestaña elegida.
    const tecnicas = screen.getByRole('tab', { name: /^Técnicas: / });
    await user.click(tecnicas);
    expect(tecnicas.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
  });

  it('una unidad lograda sale colapsada como «Dominada»', async () => {
    sharedMockDb().currentUserId = DEMO_CERT_USER_ID;
    renderAt('/app');
    expect((await screen.findAllByText('Dominada')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Vigente hasta/).length).toBeGreaterThan(0);
  });

  it('el avance trae racha, XP reciente y el recordatorio (07:00–16:30, app o correo, L-S)', async () => {
    const user = userEvent.setup({ delay: null });
    const save = vi.spyOn(api, 'updateReminder');
    renderAt('/app/avance');
    const resumen = await screen.findByRole('list', { name: 'Resumen' });
    expect(within(resumen).getByText('Racha actual')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Días con práctica de las últimas 4 semanas' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'XP reciente' })).toBeTruthy();

    const hora = screen.getByLabelText('Hora');
    await user.clear(hora);
    await user.type(hora, '17:00');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Elige una hora entre 07:00 y 16:30.')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();

    await user.clear(hora);
    await user.type(hora, '08:15');
    await user.click(screen.getByRole('radio', { name: 'Correo' }));
    await user.click(screen.getByRole('button', { name: 'sábado' }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ activo: true, hora: '08:15', canal: 'correo', dias: [1, 2, 3, 4, 5] }));
    expect(await screen.findByText('Guardado')).toBeTruthy();
  });

  it('abrir una lección abre una sesión con el dispositivo según el ancho', async () => {
    const sesion = vi.spyOn(api, 'startSession');
    renderAt('/app/leccion/l-1');
    await screen.findAllByRole('heading', { level: 1 });
    await waitFor(() => expect(sesion).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'leccion', refId: 'l-1', dispositivo: 'pc' })));
  });
});

describe('«Me pasó esto», mis reportes y actividades', () => {
  it('envía sin el nombre por defecto, tapa datos del ciudadano y aparece en mis reportes', async () => {
    const user = userEvent.setup({ delay: null });
    const crear = vi.spyOn(api, 'createReport');
    renderAt('/app/reportar');
    expect(await screen.findByRole('heading', { level: 1, name: 'Me pasó esto' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Mostrar mi nombre' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(/Tapamos cédulas, teléfonos, correos y nombres del ciudadano/)).toBeTruthy();
    const enviar = screen.getByRole('button', { name: 'Enviar' });
    expect((enviar as HTMLButtonElement).disabled).toBe(true);
    await screen.findByRole('option', { name: 'SuperCADE CAD' });
    await user.type(screen.getByRole('textbox', { name: /¿Qué pasó\?/ }), 'Doña Rosa Pérez con cédula 41.234.567 no tenía turno y gritó.');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Punto' }), 'p-cad');
    await user.click(enviar);
    expect(await screen.findByRole('heading', { level: 1, name: 'Reporte enviado' })).toBeTruthy();
    expect(crear).toHaveBeenCalledWith(expect.objectContaining({ mostrarNombre: false, modo: 'chat', puntoId: 'p-cad' }));
    expect(screen.queryByText(/41\.234/)).toBeNull();
    await user.click(screen.getByRole('link', { name: 'Ver mis reportes' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mis reportes' })).toBeTruthy();
    expect(screen.getByText(/Ese certificado se reemplazó/)).toBeTruthy();
    expect(screen.getAllByText('Recibido').length).toBeGreaterThan(0);
  });

  it('dicta con el STT de la app (voz simulada) y manda el modo voz', async () => {
    const user = userEvent.setup({ delay: null });
    const crear = vi.spyOn(api, 'createReport');
    renderAt('/app/reportar');
    await user.click(await screen.findByRole('button', { name: 'Dictar' }));
    await user.click(await screen.findByRole('button', { name: 'Listo' }));
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: /¿Qué pasó\?/ });
    await waitFor(() => expect(area.value).toMatch(/coordinador/));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByRole('heading', { level: 1, name: 'Reporte enviado' });
    expect(crear).toHaveBeenCalledWith(expect.objectContaining({ modo: 'voz' }));
  });

  it('actividades de la entidad: «Asistí» suma una sola vez', async () => {
    const user = userEvent.setup({ delay: null });
    renderAt('/app/actividades');
    const card = await screen.findByRole('article', { name: 'Caminata de escucha con gestores' });
    expect(within(card).getByText('12')).toBeTruthy();
    await user.click(within(card).getByRole('button', { name: 'Asistí' }));
    expect(await within(card).findByText('Asististe')).toBeTruthy();
    expect(within(card).getByText('13')).toBeTruthy();
    expect(screen.queryByText('Taller de lenguaje claro')).toBeNull();
  });

  it('el certificado dice hasta cuándo está vigente', async () => {
    sharedMockDb().currentUserId = DEMO_CERT_USER_ID;
    renderAt('/app/certificado');
    expect(await screen.findByText('Vigente hasta')).toBeTruthy();
    expect(screen.getByText('Cuidador de la Confianza')).toBeTruthy();
  });
});
