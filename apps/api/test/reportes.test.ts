import { afterEach, describe, expect, it } from 'vitest';
import { AdminCaseDraftResponse, ReportResponse, ReportsResponse, XP_REGLAS } from '@servigov/contracts';
import { mockReportes, type Reportes } from '@servigov/ai';
import { schema, SEED } from '@servigov/db';
import { createFakeAiServices } from '../src/services/ai';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const call = (cookie: string, method: 'GET' | 'POST', url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

const crear = async (cookie: string, body: Record<string, unknown>) => {
  const res = await call(cookie, 'POST', '/api/reportes', body);
  expect(res.statusCode, res.body).toBe(201);
  return ReportResponse.parse(res.json()).reporte;
};

const bandeja = async (cookie: string, query = '') => ReportsResponse.parse((await call(cookie, 'GET', `/api/contenido/reportes${query}`)).json()).reportes;

const CON_DATOS =
  'La señora María Pérez, cédula 1.023.456.789, celular 300 123 4567, correo maria.perez@correo.example, llegó en el carro de placa ABC123 y no supe qué hacer.';

/** IA con espía: guarda lo que recibe y delega en la simulada. */
const espia = (over: Partial<Reportes> = {}) => {
  const recibido: string[] = [];
  const base = mockReportes();
  const reportes: Reportes = {
    triage: async (input) => {
      recibido.push(input.texto);
      return (over.triage ?? base.triage)(input);
    },
    draftCase: over.draftCase ?? base.draftCase,
  };
  return { recibido, reportes };
};

const conIa = (reportes: Reportes) => makeApp({ ai: createFakeAiServices({ reportes }) });

const xpReportes = async (userId: string) =>
  (await t.db.db.select().from(schema.xpLedger)).filter((f) => f.userId === userId && f.motivo === 'reporte_enviado');

describe('«me pasó esto»: redacción y privacidad', () => {
  it('tapa cédula, teléfono, correo y placa antes de la IA y de guardar; la IA tapa el nombre', async () => {
    const { recibido, reportes } = espia();
    t = await conIa(reportes);
    const laura = await login(t, SEED.emails.laura);
    const r = await crear(laura, { texto: CON_DATOS });

    // La IA nunca vio los datos.
    expect(recibido).toHaveLength(1);
    expect(recibido[0]).not.toMatch(/1\.023|300 123|maria\.perez@|ABC123/);
    expect(recibido[0]).toMatch(/\[cédula\].*\[teléfono\].*\[correo\].*\[placa\]/);

    // Solo se guarda el texto redactado (también sin el nombre).
    const row = await t.deps.repos.getReportRow(r.id);
    for (const texto of [r.texto, row!.textoRedactado]) {
      expect(texto).not.toMatch(/María|Pérez|1\.023|300 123|maria\.perez|ABC123/);
      expect(texto).toMatch(/\[nombre\]/);
    }
    expect(r).toMatchObject({ estado: 'nuevo', autor: null, caseId: null });
    expect(r.sugerenciaIa).toMatchObject({ categoria: 'fuera_de_protocolo' });
  });

  it('sin mostrarNombre el equipo de contenido no ve el autor; con mostrarNombre sí', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const diana = await login(t, SEED.emails.diana);
    const anonimo = await crear(laura, { texto: 'Un ciudadano preguntó por un trámite que no está en el manual.' });
    const firmado = await crear(laura, { texto: 'Llegó una persona sorda y no teníamos intérprete.', mostrarNombre: true });

    const vistos = await bandeja(diana);
    const a = vistos.find((r) => r.id === anonimo.id)!;
    const f = vistos.find((r) => r.id === firmado.id)!;
    expect(a.autor).toBeNull();
    expect(JSON.stringify(a)).not.toMatch(new RegExp(`${SEED.users.laura}|Laura`));
    expect(f.autor).toEqual({ id: SEED.users.laura, nombre: expect.stringMatching(/Laura/) });

    const mios = ReportsResponse.parse((await call(laura, 'GET', '/api/me/reportes')).json()).reportes;
    expect(mios.map((r) => r.id).sort()).toEqual([anonimo.id, firmado.id].sort());
    const andres = await login(t, SEED.emails.andres);
    expect(ReportsResponse.parse((await call(andres, 'GET', '/api/me/reportes')).json()).reportes).toEqual([]);
  });
});

describe('bandeja de contenido', () => {
  it('permisos: servidor y mentora no la ven; contenido y admin ven todas las entidades', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const marta = await login(t, SEED.emails.marta);
    const julia = await login(t, SEED.emails.julia);
    const diana = await login(t, SEED.emails.diana);
    const carlos = await login(t, SEED.emails.carlos);
    const propio = await crear(laura, { texto: 'El sistema se cayó y la fila llegó hasta la calle.' });
    const otra = await crear(julia, { texto: 'Un ciudadano no entendía los requisitos del trámite.' });

    expect((await t.app.inject({ method: 'GET', url: '/api/contenido/reportes' })).statusCode).toBe(401);
    expect((await call(laura, 'GET', '/api/contenido/reportes')).statusCode).toBe(403);
    expect((await call(marta, 'GET', '/api/contenido/reportes')).statusCode).toBe(403);
    expect((await call(laura, 'POST', `/api/contenido/reportes/${propio.id}`, { estado: 'descartado' })).statusCode).toBe(403);
    expect((await call(laura, 'POST', `/api/contenido/reportes/${propio.id}/caso`)).statusCode).toBe(403);

    for (const quien of [diana, carlos]) {
      const ids = (await bandeja(quien)).map((r) => r.id);
      expect(ids).toEqual(expect.arrayContaining([propio.id, otra.id]));
    }
    expect((await bandeja(diana)).find((r) => r.id === otra.id)!.entityId).toBe(SEED.otherEntity);
  });

  it('orden: primero los de riesgo, luego los nuevos (más recientes primero), luego el resto', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const diana = await login(t, SEED.emails.diana);
    const tick = () => (t.clock.now = new Date(t.clock.now.getTime() + 60_000));

    const viejo = await crear(laura, { texto: 'Un ciudadano no entendía los requisitos del trámite.' });
    tick();
    const riesgo = await crear(laura, { texto: 'Un señor me amenazó con un cuchillo en la fila.' });
    tick();
    const revisado = await crear(laura, { texto: 'La plataforma no cargaba los certificados.' });
    tick();
    const nuevo = await crear(laura, { texto: 'Llegó una persona en silla de ruedas y no había rampa.' });
    expect(riesgo.sugerenciaIa?.riesgo).toBe(true);
    expect((await call(diana, 'POST', `/api/contenido/reportes/${revisado.id}`, { estado: 'en_revision' })).statusCode).toBe(200);

    expect((await bandeja(diana)).map((r) => r.id)).toEqual([riesgo.id, nuevo.id, viejo.id, revisado.id]);
    expect((await bandeja(diana, '?estado=en_revision')).map((r) => r.id)).toEqual([revisado.id]);
  });

  it('responder exige respuesta; descartar y responder quedan con quién atendió', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const diana = await login(t, SEED.emails.diana);
    const r = await crear(laura, { texto: 'Un ciudadano preguntó por un trámite que no está en el manual.' });
    expect((await call(diana, 'POST', `/api/contenido/reportes/${r.id}`, { estado: 'respondido' })).json().error.code).toBe('respuesta_requerida');
    const ok = await call(diana, 'POST', `/api/contenido/reportes/${r.id}`, { estado: 'respondido', respuesta: 'Gracias, lo sumamos al manual.' });
    expect(ReportResponse.parse(ok.json()).reporte).toMatchObject({ estado: 'respondido', respuesta: 'Gracias, lo sumamos al manual.', atendidoPor: { id: SEED.users.diana } });
    expect((await call(diana, 'POST', '/api/contenido/reportes/no-existe', { estado: 'descartado' })).statusCode).toBe(404);
  });
});

describe('IA caída o inválida', () => {
  it('si el triage falla, el reporte se guarda igual, sin sugerencia y con nombres tapados por reglas', async () => {
    const { reportes } = espia({ triage: async () => Promise.reject(new Error('Claude no responde')) });
    t = await conIa(reportes);
    const laura = await login(t, SEED.emails.laura);
    const diana = await login(t, SEED.emails.diana);
    const r = await crear(laura, { texto: CON_DATOS });
    expect(r.sugerenciaIa).toBeNull();
    expect(r.texto).not.toMatch(/María|Pérez|1\.023|ABC123/);
    expect((await bandeja(diana)).map((x) => x.id)).toContain(r.id);
  });

  it('si la IA devuelve un texto distinto (no solo nombres tapados), se descarta su salida', async () => {
    const { reportes } = espia({
      triage: async () => ({
        textoRedactado: 'Texto inventado con el teléfono 3001234567',
        triage: { categoria: 'otro', habilidad: 'tecnica', resumen: 'x', posibleCaso: false, riesgo: false },
      }),
    });
    t = await conIa(reportes);
    const laura = await login(t, SEED.emails.laura);
    const r = await crear(laura, { texto: CON_DATOS });
    expect(r.sugerenciaIa).toBeNull();
    expect(r.texto).not.toMatch(/inventado|3001234567/);
    expect(r.texto).toMatch(/^La señora \[nombre\]/);
  });
});

describe('XP de reporte: máximo una vez al día (hora de Bogotá)', () => {
  it('dos reportes el mismo día suman una vez; el día siguiente en Bogotá vuelve a sumar', async () => {
    t = await makeApp();
    t.clock.now = new Date('2026-12-12T23:00:00.000Z'); // 18:00 del 12-dic en Bogotá (la sesión dura 12 h)
    const laura = await login(t, SEED.emails.laura);
    await crear(laura, { texto: 'Un ciudadano no entendía los requisitos del trámite.' });
    t.clock.now = new Date('2026-12-13T04:30:00.000Z'); // 23:30 del 12-dic en Bogotá
    await crear(laura, { texto: 'La plataforma no cargaba los certificados.' });
    expect(await xpReportes(SEED.users.laura)).toHaveLength(1);
    t.clock.now = new Date('2026-12-13T05:30:00.000Z'); // 00:30 del 13-dic en Bogotá
    await crear(laura, { texto: 'Llegó una persona sorda y no teníamos intérprete.' });
    const filas = await xpReportes(SEED.users.laura);
    expect(filas.map((f) => f.refId).sort()).toEqual(['2026-12-12', '2026-12-13']);
    expect(filas.every((f) => f.xp === XP_REGLAS.reporte_enviado)).toBe(true);
  });
});

describe('convertir en caso de práctica', () => {
  it('contenido convierte con el borrador de la IA; queda en borrador enlazado; se aprueba con adminApproveCase', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const diana = await login(t, SEED.emails.diana);
    const carlos = await login(t, SEED.emails.carlos);
    const r = await crear(laura, { texto: 'Un señor llegó gritando porque le negaron el turno y no supe cómo calmarlo.' });

    const res = await call(carlos, 'POST', `/api/contenido/reportes/${r.id}/caso`);
    expect(res.statusCode, res.body).toBe(201);
    const draft = AdminCaseDraftResponse.parse(res.json()).caso;
    expect(draft).toMatchObject({ estado: 'borrador', propuestoPor: 'ia', aprobadoPor: null, creadoPor: { id: SEED.users.carlos } });
    expect(draft.advertencias).toContain('desde_reporte');
    expect(draft.datosCorrectos.at(-1)).toMatch(/^Fuente: reporte/);
    expect(JSON.stringify(draft)).not.toMatch(/Laura/);

    const enlazado = (await bandeja(diana)).find((x) => x.id === r.id)!;
    expect(enlazado).toMatchObject({ estado: 'convertido_en_caso', caseId: draft.caso.id, atendidoPor: { id: SEED.users.carlos } });
    expect((await call(diana, 'POST', `/api/contenido/reportes/${r.id}/caso`)).json().error.code).toBe('reporte_ya_convertido');
    expect((await call(diana, 'POST', `/api/contenido/reportes/${r.id}`, { estado: 'descartado' })).json().error.code).toBe('reporte_convertido');

    // Eventos del programa (sin texto del reporte).
    expect(await t.deps.repos.eventPayloads(SEED.users.laura, 'reporte_enviado')).toEqual([{ reportId: r.id, categoria: 'ciudadano_agresivo', riesgo: false }]);
    expect(await t.deps.repos.eventPayloads(SEED.users.laura, 'reporte_convertido')).toEqual([{ reportId: r.id, caseId: draft.caso.id }]);

    // Lo aprueba una persona de contenido con el endpoint de siempre.
    const ok = await call(diana, 'POST', `/api/admin/cases/${draft.caso.id}/aprobar`);
    expect(ok.statusCode, ok.body).toBe(200);
    expect(AdminCaseDraftResponse.parse(ok.json()).caso).toMatchObject({ estado: 'aprobado', aprobadoPor: { id: SEED.users.diana } });
  });

  it('si el borrador de la IA falla (o trae datos), queda el determinista; un reporte sin sugerencia también se convierte', async () => {
    const { reportes } = espia({
      triage: async () => Promise.reject(new Error('caída')),
      draftCase: async () => ({ titulo: 'x', personaSimulada: 'Ana, 30', situacion: 'Llama al 3001234567', objetivo: 'y' }),
    });
    t = await conIa(reportes);
    const laura = await login(t, SEED.emails.laura);
    const diana = await login(t, SEED.emails.diana);
    const r = await crear(laura, { texto: 'Un ciudadano preguntó por un trámite que no está en el manual.' });
    expect(r.sugerenciaIa).toBeNull();
    const res = await call(diana, 'POST', `/api/contenido/reportes/${r.id}/caso`);
    expect(res.statusCode, res.body).toBe(201);
    const draft = AdminCaseDraftResponse.parse(res.json()).caso;
    expect(draft.propuestoPor).toBe('generador');
    expect(JSON.stringify(draft)).not.toMatch(/3001234567/);
  });
});
