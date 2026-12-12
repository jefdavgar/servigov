import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminDashboardResponse, AnalyticsEvent } from '@servigov/contracts';
import { AnaliticaMemoria } from '@servigov/analitica';
import { SEED, schema } from '@servigov/db';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const GOOD = [
  'Buenos días, entiendo su molestia, tres veces es mucho.',
  'Primero le muestro el paso a paso para descargar el recibo en línea.',
  '¿Le quedó claro o tiene alguna duda?',
];

async function practiceAndReview(t: TestApp) {
  const laura = await login(t, SEED.emails.laura);
  const marta = await login(t, SEED.emails.marta);
  const call = (cookie: string, method: 'GET' | 'POST', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const s = (await call(laura, 'POST', '/api/practice/start', { caseId: SEED.cases.empatia })).json();
  for (const texto of GOOD) await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto });
  const fin = await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`);
  t.clock.now = new Date(t.clock.now.getTime() + 30 * 60_000);
  const rev = await call(marta, 'POST', `/api/reviews/${s.attempt.id}`, { decision: 'ajusta', ajustes: [{ criterio: 'cierre', puntaje: 50 }], motivo: 'Faltó acordar el siguiente paso' });
  return { laura, marta, call, attemptId: s.attempt.id as string, fin, rev };
}

describe('eventos → Postgres (fuente de verdad) → analítica', () => {
  it('cada evento queda en `events` y la copia lleva solo ids y puntajes', async () => {
    const analitica = new AnaliticaMemoria();
    const spy = vi.spyOn(analitica, 'registrarLote');
    t = await makeApp({ analitica });
    const { attemptId, fin, rev } = await practiceAndReview(t);
    expect(fin.statusCode).toBe(200);
    expect(rev.statusCode).toBe(200);

    const tipos = (await t.db.db.select().from(schema.events)).map((e) => e.tipo);
    for (const tipo of ['codigo_pedido', 'codigo_verificado', 'practica_iniciada', 'practica_finalizada', 'practica_enviada', 'practica_validada']) {
      expect(tipos).toContain(tipo);
    }

    const copies = spy.mock.calls.flatMap((c) => c[0]);
    const tiposCopiados = copies.map((e) => AnalyticsEvent.parse(e).tipo);
    expect(tiposCopiados).toEqual(expect.arrayContaining(['ruta_asignada', 'practica_enviada', 'practica_validada']));
    expect(tiposCopiados).not.toContain('codigo_pedido');
    const json = JSON.stringify(copies);
    expect(json).not.toMatch(/@|Laura|Marta|modelo/);
    expect(json).toContain(attemptId);
  });

  it('si la analítica falla, la petición sigue y Postgres guarda el evento', async () => {
    const analitica = new AnaliticaMemoria();
    vi.spyOn(analitica, 'registrarLote').mockRejectedValue(new Error('ClickHouse caído'));
    t = await makeApp({ analitica });
    const { fin, rev, attemptId } = await practiceAndReview(t);
    expect(fin.statusCode).toBe(200);
    expect(rev.statusCode).toBe(200);
    const rows = (await t.db.db.select().from(schema.events)).filter((r) => r.tipo === 'practica_validada');
    expect(rows.map((r) => r.payload['attemptId'])).toEqual([attemptId]);
  });
});

describe('GET /admin/dashboard', () => {
  it('admin y mentora ven su entidad con las 5 consultas; el servidor no entra', async () => {
    t = await makeApp();
    const { laura, marta, call } = await practiceAndReview(t);
    const carlos = await login(t, SEED.emails.carlos);
    const julia = await login(t, SEED.emails.julia);

    const r = await call(carlos, 'GET', '/api/admin/dashboard');
    expect(r.statusCode).toBe(200);
    const d = AdminDashboardResponse.parse(r.json());
    expect(d.entityId).toBe(SEED.entity);
    expect(d.fuente).toBe('memoria');
    expect(d.avancePorRuta).toEqual([
      expect.objectContaining({ routeId: SEED.route, inscritos: 2, practicasEnviadas: 1, practicasValidadas: 1, certificados: 0 }),
    ]);
    expect(d.criteriosDebiles[0]).toEqual({ criterio: 'cierre', promedioMentora: 50, revisiones: 1 });
    expect(d.tiempoHastaValidacion[0]).toMatchObject({ revisiones: 1, promedioMinutos: 30 });
    expect(d.tasaDeAjuste[0]).toMatchObject({ revisiones: 1, ajustadas: 1, tasaAjuste: 1 });

    expect(AdminDashboardResponse.parse((await call(marta, 'GET', '/api/admin/dashboard')).json()).avancePorRuta).toHaveLength(1);
    const otra = AdminDashboardResponse.parse((await call(julia, 'GET', '/api/admin/dashboard')).json());
    expect(otra.entityId).toBe(SEED.otherEntity);
    expect(otra.avancePorRuta).toEqual([]);
    expect((await call(laura, 'GET', '/api/admin/dashboard')).statusCode).toBe(403);
  });

  it('contenido lo lee (D14 saca de ahí la ruta de la entidad): solo números de su entidad', async () => {
    t = await makeApp();
    const diana = await login(t, SEED.emails.diana);
    const r = await t.app.inject({ method: 'GET', url: '/api/admin/dashboard', headers: { cookie: diana } });
    expect(r.statusCode).toBe(200);
    const d = AdminDashboardResponse.parse(r.json());
    expect(d.entityId).toBe(SEED.entity);
    expect(d.avancePorRuta.map((x) => x.routeId)).toEqual([SEED.route]);
    expect(r.body).not.toMatch(/@|Laura|Marta/);
  });
});
