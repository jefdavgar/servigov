import { afterEach, describe, expect, it } from 'vitest';
import { CertificateResponse, CertificateStatusResponse } from '@servigov/contracts';
import { schema, SEED } from '@servigov/db';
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

async function setup() {
  t = await makeApp();
  const laura = await login(t, SEED.emails.laura);
  const marta = await login(t, SEED.emails.marta);
  const call = (cookie: string, method: 'GET' | 'POST', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const validated = async (caseId: string) => {
    const s = (await call(laura, 'POST', '/api/practice/start', { caseId })).json();
    for (const texto of GOOD) await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto });
    await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    expect((await call(marta, 'POST', `/api/reviews/${s.attempt.id}`, { decision: 'confirma' })).statusCode).toBe(200);
  };
  const status = async () => {
    const r = await call(laura, 'GET', `/api/certificates/${SEED.route}`);
    expect(r.statusCode, r.body).toBe(200);
    return CertificateStatusResponse.parse(r.json());
  };
  const eventCount = async () => (await t.db.db.select().from(schema.events)).length;
  return { laura, marta, call, validated, status, eventCount };
}

describe('GET /certificates/:routeId (solo consulta)', () => {
  it('dice qué falta sin emitir ni registrar nada', async () => {
    const { status, eventCount } = await setup();
    const before = await eventCount();
    expect(await status()).toEqual({
      certificado: null,
      puedeSolicitar: false,
      unidadesPendientes: [SEED.units[0], SEED.units[1], SEED.units[2]],
      razon: 'faltan_unidades_validadas',
    });
    await status();
    expect(await eventCount()).toBe(before);
    const solicitados = (await t.db.db.select().from(schema.events)).filter((e) => e.tipo === 'certificado_solicitado');
    expect(solicitados).toEqual([]);
    expect(await t.db.db.select().from(schema.certificates)).toEqual([]);
  });

  it('con las obligatorias validadas puede solicitarlo; ya emitido devuelve el certificado', async () => {
    const { laura, call, validated, status, eventCount } = await setup();
    for (const c of [SEED.cases.empatia, SEED.cases.claridad, SEED.cases.informacion]) await validated(c);
    const before = await eventCount();
    expect(await status()).toEqual({ certificado: null, puedeSolicitar: true, unidadesPendientes: [], razon: null });
    expect(await eventCount()).toBe(before);
    expect(await t.db.db.select().from(schema.certificates)).toEqual([]);

    const issued = CertificateResponse.parse((await call(laura, 'POST', `/api/certificates/${SEED.route}`)).json()).certificado;
    const after = await eventCount();
    expect(await status()).toEqual({ certificado: issued, puedeSolicitar: false, unidadesPendientes: [], razon: null });
    expect(await eventCount()).toBe(after);
  });

  it('otra ruta: 404; otros roles: 403; sin sesión: 401', async () => {
    const { laura, marta, call } = await setup();
    expect((await call(laura, 'GET', '/api/certificates/00000000-0000-4000-8000-000000000999')).statusCode).toBe(404);
    expect((await call(marta, 'GET', `/api/certificates/${SEED.route}`)).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: `/api/certificates/${SEED.route}` })).statusCode).toBe(401);
  });
});
