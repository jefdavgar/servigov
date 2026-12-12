import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminRouteResponse, AdminRoutesResponse, CertificateResponse, CertificateStatusResponse } from '@servigov/contracts';
import { schema, SEED } from '@servigov/db';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const U = SEED.units;
const ROUTE_URL = `/api/admin/routes/${SEED.route}`;
const GOOD = [
  'Buenos días, entiendo su molestia, tres veces es mucho.',
  'Primero le muestro el paso a paso para descargar el recibo en línea.',
  '¿Le quedó claro o tiene alguna duda?',
];

async function setup() {
  t = await makeApp();
  const call = (cookie: string, method: 'GET' | 'PUT' | 'POST', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  return { call };
}

/** Todas las unidades de la ruta, en el orden dado; obligatorias las de `required`. */
const units = (order: readonly string[], required: readonly string[]) =>
  order.map((unitId, orden) => ({ unitId, orden, obligatoria: required.includes(unitId) }));

describe('GET /admin/routes', () => {
  it('lista solo las rutas de la entidad de la sesión (admin, contenido y mentora)', async () => {
    const { call } = await setup();
    for (const email of [SEED.emails.carlos, SEED.emails.diana, SEED.emails.marta]) {
      const r = await call(await login(t, email), 'GET', '/api/admin/routes');
      expect(r.statusCode, email).toBe(200);
      expect(AdminRoutesResponse.parse(r.json()).rutas.map((x) => x.id)).toEqual([SEED.route, SEED.programRoute]);
    }
    const julia = await call(await login(t, SEED.emails.julia), 'GET', '/api/admin/routes');
    expect(AdminRoutesResponse.parse(julia.json()).rutas).toEqual([]);
    expect((await call(await login(t, SEED.emails.laura), 'GET', '/api/admin/routes')).statusCode).toBe(403);
  });
});

describe('GET /admin/routes/:id', () => {
  it('admin, contenido y mentora leen la ruta con sus unidades y el catálogo', async () => {
    const { call } = await setup();
    for (const email of [SEED.emails.carlos, SEED.emails.diana, SEED.emails.marta]) {
      const r = await call(await login(t, email), 'GET', ROUTE_URL);
      expect(r.statusCode, email).toBe(200);
      const body = AdminRouteResponse.parse(r.json());
      expect(body.ruta).toMatchObject({ id: SEED.route, entityId: SEED.entity, umbral: 70 });
      expect(body.unidades.map((u) => [u.unitId, u.orden, u.obligatoria])).toEqual([
        [U[0], 1, true],
        [U[1], 2, true],
        [U[2], 3, true],
        [U[3], 4, false],
        [U[4], 5, false],
      ]);
      expect(body.catalogo!.map((u) => u.id)).toEqual((await t.deps.repos.listUnits()).map((u) => u.id));
      expect(body.catalogo!.map((u) => u.id)).toEqual(expect.arrayContaining([...U]));
      expect(body.catalogo!.find((u) => u.id === U[1])!.titulo).toBe('Lenguaje claro');
    }
  });

  it('servidor 403; otra entidad o ruta inexistente 404', async () => {
    const { call } = await setup();
    expect((await call(await login(t, SEED.emails.laura), 'GET', ROUTE_URL)).statusCode).toBe(403);
    const julia = await login(t, SEED.emails.julia);
    expect((await call(julia, 'GET', ROUTE_URL)).json().error.code).toBe('ruta_no_encontrada');
    const carlos = await login(t, SEED.emails.carlos);
    expect((await call(carlos, 'GET', '/api/admin/routes/00000000-0000-4000-8000-000000000999')).statusCode).toBe(404);
  });
});

describe('PUT /admin/routes/:id (D14)', () => {
  it('admin cambia orden, obligatorias y umbral; emite ruta_actualizada solo en Postgres', async () => {
    const { call } = await setup();
    const carlos = await login(t, SEED.emails.carlos);
    const copy = vi.spyOn(t.deps.analitica, 'registrarLote');
    const order = [U[1], U[0], U[2], U[4], U[3]];
    const r = await call(carlos, 'PUT', ROUTE_URL, { umbral: 80, unidades: units(order, [U[0], U[1], U[4]]) });
    expect(r.statusCode, r.body).toBe(200);
    const body = AdminRouteResponse.parse(r.json());
    expect(body.ruta.umbral).toBe(80);
    expect(body.unidades.map((u) => [u.unitId, u.orden, u.obligatoria])).toEqual([
      [U[1], 1, true],
      [U[0], 2, true],
      [U[2], 3, false],
      [U[4], 4, true],
      [U[3], 5, false],
    ]);
    expect(body.catalogo).toHaveLength((await t.deps.repos.listUnits()).length);
    expect(AdminRouteResponse.parse((await call(carlos, 'GET', ROUTE_URL)).json())).toEqual(body);

    const events = (await t.db.db.select().from(schema.events)).filter((e) => e.tipo === 'ruta_actualizada');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ userId: SEED.users.carlos, payload: { routeId: SEED.route, cambios: ['umbral', 'unidades'] } });
    expect(copy.mock.calls.flatMap((c) => c[0]).some((e) => (e as { tipo?: string }).tipo === 'ruta_actualizada')).toBe(false);
  });

  it('contenido también la edita; la mentora solo lee', async () => {
    const { call } = await setup();
    const diana = await login(t, SEED.emails.diana);
    expect((await call(diana, 'PUT', ROUTE_URL, { umbral: 60 })).statusCode).toBe(200);
    const marta = await login(t, SEED.emails.marta);
    expect((await call(marta, 'PUT', ROUTE_URL, { umbral: 90 })).statusCode).toBe(403);
    expect((await call(await login(t, SEED.emails.laura), 'PUT', ROUTE_URL, { umbral: 90 })).statusCode).toBe(403);
    expect((await call(await login(t, SEED.emails.julia), 'PUT', ROUTE_URL, { umbral: 90 })).statusCode).toBe(403);
    expect(AdminRouteResponse.parse((await call(marta, 'GET', ROUTE_URL)).json()).ruta.umbral).toBe(60);
  });

  it('valida con zod: umbral 0-100, sin repetidas ni ajenas; no cambia nada si falla', async () => {
    const { call } = await setup();
    const carlos = await login(t, SEED.emails.carlos);
    const code = async (body: object) => (await call(carlos, 'PUT', ROUTE_URL, body)).json().error.code;
    expect(await code({ umbral: 101 })).toBe('datos_invalidos');
    expect(await code({ umbral: -1 })).toBe('datos_invalidos');
    expect(await code({ umbral: 80, unidades: units([U[0], U[0], U[1], U[2], U[3], U[4]], [U[0]]) })).toBe('unidades_repetidas');
    expect(await code({ umbral: 80, unidades: units([...U, '00000000-0000-4000-8000-000000000999'], [U[0]]) })).toBe('unidad_ajena');
    expect(await code({ umbral: 80, unidades: units([U[0], U[1]], [U[0]]) })).toBe('unidades_incompletas');
    expect(await code({ unidades: units([...U], []) })).toBe('sin_obligatorias');
    const body = AdminRouteResponse.parse((await call(carlos, 'GET', ROUTE_URL)).json());
    expect(body.ruta.umbral).toBe(70);
    expect(body.unidades.filter((u) => u.obligatoria).map((u) => u.unitId)).toEqual([U[0], U[1], U[2]]);
    expect((await t.db.db.select().from(schema.events)).filter((e) => e.tipo === 'ruta_actualizada')).toEqual([]);
  });

  it('cambiar la ruta no altera certificados ya emitidos', async () => {
    const { call } = await setup();
    const laura = await login(t, SEED.emails.laura);
    const marta = await login(t, SEED.emails.marta);
    for (const caseId of [SEED.cases.empatia, SEED.cases.claridad, SEED.cases.informacion]) {
      const s = (await call(laura, 'POST', '/api/practice/start', { caseId })).json();
      for (const texto of GOOD) await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto });
      await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`);
      t.clock.now = new Date(t.clock.now.getTime() + 60_000);
      expect((await call(marta, 'POST', `/api/reviews/${s.attempt.id}`, { decision: 'confirma' })).statusCode).toBe(200);
    }
    const issued = CertificateResponse.parse((await call(laura, 'POST', `/api/certificates/${SEED.route}`)).json()).certificado;
    const rowsBefore = await t.db.db.select().from(schema.certificates);
    const attemptsBefore = (await t.db.db.select().from(schema.attempts)).map((a) => a.estado);

    const carlos = await login(t, SEED.emails.carlos);
    const put = await call(carlos, 'PUT', ROUTE_URL, { umbral: 100, unidades: units([U[4], U[3], U[2], U[1], U[0]], [...U]) });
    expect(put.statusCode, put.body).toBe(200);

    expect(await t.db.db.select().from(schema.certificates)).toEqual(rowsBefore);
    expect((await t.db.db.select().from(schema.attempts)).map((a) => a.estado)).toEqual(attemptsBefore);
    const st = CertificateStatusResponse.parse((await call(laura, 'GET', `/api/certificates/${SEED.route}`)).json());
    expect(st.certificado).toEqual(issued);
    const again = await call(laura, 'POST', `/api/certificates/${SEED.route}`);
    expect(again.statusCode).toBe(200);
    expect(CertificateResponse.parse(again.json()).certificado).toEqual(issued);
  });
});
