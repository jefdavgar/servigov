import { afterEach, describe, expect, it } from 'vitest';
import { AdminCaseDraftResponse, AdminCasesResponse, AdminTramitesResponse, MyRouteResponse } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const call = (cookie: string, method: 'GET' | 'POST', url: string, payload?: object) =>
  t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

describe('casos desde Croma (borrador → persona que valida)', () => {
  it('contenido propone desde la ficha; el borrador no aparece en la práctica hasta que contenido lo aprueba', async () => {
    t = await makeApp();
    const diana = await login(t, SEED.emails.diana);
    const carlos = await login(t, SEED.emails.carlos);
    const laura = await login(t, SEED.emails.laura);
    const unit = SEED.units[2]!;

    const tramites = AdminTramitesResponse.parse((await call(diana, 'GET', '/api/admin/tramites?texto=predial')).json());
    expect(tramites.resultados[0]).toMatchObject({ ejemplo: true });
    const tramiteId = tramites.resultados[0]!.id;

    const created = await call(carlos, 'POST', '/api/admin/cases/desde-tramite', { tramiteId, unitId: unit, canal: 'presencial' });
    expect(created.statusCode).toBe(201);
    const draft = AdminCaseDraftResponse.parse(created.json()).caso;
    expect(draft).toMatchObject({ estado: 'borrador', aprobadoPor: null, creadoPor: { id: SEED.users.carlos } });
    expect(draft.datosCorrectos.at(-1)).toMatch(/^Fuente: ficha SUIT/);
    expect((await call(diana, 'POST', '/api/admin/cases/desde-tramite', { tramiteId, unitId: unit })).json().error.code).toBe('caso_existente');

    // Un borrador nunca aparece en la práctica.
    const inRoute = async () => {
      const r = MyRouteResponse.parse((await call(laura, 'GET', '/api/me/route')).json());
      return r.unidades.length > 0;
    };
    expect(await inRoute()).toBe(true);
    const start = await call(laura, 'POST', '/api/practice/start', { caseId: draft.caso.id });
    expect(start.statusCode).toBe(404);
    expect(AdminCasesResponse.parse((await call(diana, 'GET', '/api/admin/cases?estado=borrador')).json()).casos.map((c) => c.caso.id)).toEqual([draft.caso.id]);

    // Solo contenido valida (el admin no).
    expect((await call(carlos, 'POST', `/api/admin/cases/${draft.caso.id}/aprobar`)).statusCode).toBe(403);
    const ok = await call(diana, 'POST', `/api/admin/cases/${draft.caso.id}/aprobar`);
    expect(ok.statusCode).toBe(200);
    expect(AdminCaseDraftResponse.parse(ok.json()).caso).toMatchObject({ estado: 'aprobado', aprobadoPor: { id: SEED.users.diana, nombre: 'Diana Castro' } });
    expect((await call(diana, 'POST', `/api/admin/cases/${draft.caso.id}/aprobar`)).json().error.code).toBe('caso_ya_aprobado');

    const started = await call(laura, 'POST', '/api/practice/start', { caseId: draft.caso.id });
    expect(started.statusCode).toBe(201);
    expect(started.json().mensajes[0].isAi).toBe(true);
  });

  it('validaciones y roles', async () => {
    t = await makeApp();
    const diana = await login(t, SEED.emails.diana);
    const marta = await login(t, SEED.emails.marta);
    expect((await call(diana, 'POST', '/api/admin/cases/desde-tramite', { tramiteId: 'no-existe', unitId: SEED.units[0] })).statusCode).toBe(404);
    expect((await call(diana, 'POST', '/api/admin/cases/desde-tramite', { tramiteId: 'ejemplo-predial', unitId: '00000000-0000-4000-8000-000000000999' })).json().error.code).toBe('unidad_invalida');
    expect((await call(marta, 'POST', '/api/admin/cases/desde-tramite', { tramiteId: 'ejemplo-predial', unitId: SEED.units[0] })).statusCode).toBe(403);
    expect((await call(diana, 'POST', `/api/admin/cases/${SEED.cases.empatia}/aprobar`)).statusCode).toBe(404);
  });
});

describe('GET /admin/cases: unidades de la entidad (aditivo)', () => {
  it('trae las unidades de las rutas de la entidad con su título, en orden', async () => {
    t = await makeApp();
    for (const email of [SEED.emails.diana, SEED.emails.carlos]) {
      const body = AdminCasesResponse.parse((await call(await login(t, email), 'GET', '/api/admin/cases')).json());
      // Las 5 de la demo primero; después las del programa (ruta «Cuidadores de la Confianza»).
      expect(body.unidades!.map((u) => u.id).slice(0, SEED.units.length)).toEqual([...SEED.units]);
      expect(body.unidades![0]!.titulo).toBe('Escuchar y reconocer la emoción');
    }
  });

  it('entidad sin rutas todavía: el catálogo completo (el front no tiene que buscarlas por otro lado)', async () => {
    t = await makeApp();
    await t.deps.repos.createUser({ entityId: SEED.otherEntity, email: 'contenido@movilidad.example', nombre: 'Equipo de contenido', rol: 'contenido', canal: 'virtual', mentorId: null });
    const body = AdminCasesResponse.parse((await call(await login(t, 'contenido@movilidad.example'), 'GET', '/api/admin/cases')).json());
    expect(body.unidades!.map((u) => u.id)).toEqual((await t.deps.repos.listUnits()).map((u) => u.id));
  });
});

describe('cuatro ojos en casos', () => {
  it('quien creó el borrador no lo aprueba; otra persona de contenido sí', async () => {
    t = await makeApp();
    const diana = await login(t, SEED.emails.diana);
    const camila = await login(t, 'camila.ortiz@tramites.example');
    const tramites = AdminTramitesResponse.parse((await call(diana, 'GET', '/api/admin/tramites?texto=predial')).json());
    const created = await call(diana, 'POST', '/api/admin/cases/desde-tramite', { tramiteId: tramites.resultados[0]!.id, unitId: SEED.units[2]!, canal: 'presencial' });
    expect(created.statusCode).toBe(201);
    const id = AdminCaseDraftResponse.parse(created.json()).caso.caso.id;
    const propia = await call(diana, 'POST', `/api/admin/cases/${id}/aprobar`);
    expect(propia.statusCode).toBe(403);
    expect(propia.json().error.code).toBe('mismo_autor');
    expect((await call(camila, 'POST', `/api/admin/cases/${id}/aprobar`)).statusCode).toBe(200);
  });
});
