import { afterEach, describe, expect, it } from 'vitest';
import { ActivitiesResponse, ActivityResponse, XP_REGLAS, type ActivityProposer, type Role } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { PENDIENTE } from '../src/domain/activity';
import { createFakeAiServices } from '../src/services/ai';
import { makeApp, sessionCookie, type TestApp } from './helpers';

let t: TestApp;
afterEach(() => t?.close());

const U = SEED.users;

async function setup(actividades?: ActivityProposer) {
  t = await makeApp(actividades ? { ai: createFakeAiServices({ actividades }) } : {});
  const nuevo = async (email: string, rol: Role, entityId: string = SEED.entity) =>
    (await t.deps.repos.createUser({ entityId, email, nombre: email.split('@')[0]!, rol, canal: 'presencial', mentorId: null })).id;
  const ids = {
    enlace: await nuevo('elena@tramites.example', 'enlace'),
    enlace2: await nuevo('ema@tramites.example', 'enlace'),
    enlaceOtra: await nuevo('olga@movilidad.example', 'enlace', SEED.otherEntity),
    servidorOtra: await nuevo('oscar@movilidad.example', 'servidor', SEED.otherEntity),
  };
  const as = (id: string) => sessionCookie(t.app, id, t.clock.now);
  const call = (who: string | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    t.app.inject({ method, url, ...(who ? { headers: { cookie: as(who) } } : {}), ...(payload ? { payload } : {}) });
  return { ids, call };
}

const IDEA = { idea: 'lunes al parque con gestores', lugar: 'Parque Nacional' };

describe('actividades: permisos por rol', () => {
  it('solo el enlace propone y lista las de su entidad; revisan contenido y admin; los servidores ven lo aprobado', async () => {
    const { ids, call } = await setup();
    expect((await call(null, 'POST', '/api/entidad/actividades/propuesta', IDEA)).statusCode).toBe(401);
    for (const who of [U.laura, U.marta, U.diana, U.carlos]) {
      expect((await call(who, 'POST', '/api/entidad/actividades/propuesta', IDEA)).statusCode).toBe(403);
      expect((await call(who, 'GET', '/api/entidad/actividades')).statusCode).toBe(403);
    }
    const r = await call(ids.enlace, 'POST', '/api/entidad/actividades/propuesta', IDEA);
    expect(r.statusCode).toBe(201);
    const a = ActivityResponse.parse(r.json()).actividad;
    expect(a).toMatchObject({ estado: 'borrador', propuestaIa: true, entityId: SEED.entity, autor: { id: ids.enlace }, lugar: 'Parque Nacional', asistentes: 0 });

    // Su entidad sí; la otra entidad no ve nada.
    expect(ActivitiesResponse.parse((await call(ids.enlace2, 'GET', '/api/entidad/actividades')).json()).actividades.map((x) => x.id)).toEqual([a.id]);
    expect(ActivitiesResponse.parse((await call(ids.enlaceOtra, 'GET', '/api/entidad/actividades')).json()).actividades).toEqual([]);

    for (const who of [ids.enlace, U.laura, U.marta]) expect((await call(who, 'GET', '/api/revision/actividades')).statusCode).toBe(403);
    for (const who of [ids.enlace, U.marta, U.diana, U.carlos]) expect((await call(who, 'GET', '/api/me/actividades')).statusCode).toBe(403);

    // En borrador nadie lo revisa ni lo ve un servidor.
    expect(ActivitiesResponse.parse((await call(U.diana, 'GET', '/api/revision/actividades')).json()).actividades).toEqual([]);
    expect(ActivitiesResponse.parse((await call(U.laura, 'GET', '/api/me/actividades')).json()).actividades).toEqual([]);
  });
});

describe('actividades: edición solo del autor y en borrador', () => {
  it('otro enlace no edita (403), otra entidad no la encuentra (404) y tras enviar ya nadie edita (409)', async () => {
    const { ids, call } = await setup();
    const a = ActivityResponse.parse((await call(ids.enlace, 'POST', '/api/entidad/actividades/propuesta', IDEA)).json()).actividad;
    const url = `/api/entidad/actividades/${a.id}`;

    const ed = await call(ids.enlace, 'PUT', url, { titulo: 'Pausa activa del lunes', materiales: ['Cronómetro'] });
    expect(ed.statusCode).toBe(200);
    expect(ActivityResponse.parse(ed.json()).actividad).toMatchObject({ titulo: 'Pausa activa del lunes', materiales: ['Cronómetro'], lugar: 'Parque Nacional' });
    expect((await call(ids.enlace, 'PUT', url, { duracionMin: 5 })).json().error.code).toBe('datos_invalidos');

    expect((await call(ids.enlace2, 'PUT', url, { titulo: 'X' })).json().error.code).toBe('solo_autor');
    expect((await call(ids.enlace2, 'POST', `${url}/enviar`)).statusCode).toBe(403);
    expect((await call(ids.enlaceOtra, 'PUT', url, { titulo: 'X' })).statusCode).toBe(404);
    expect((await call(ids.enlace, 'PUT', '/api/entidad/actividades/no-es-un-id', { titulo: 'X' })).statusCode).toBe(404);

    const env = await call(ids.enlace, 'POST', `${url}/enviar`);
    expect(ActivityResponse.parse(env.json()).actividad.estado).toBe('en_revision');
    const tarde = await call(ids.enlace, 'PUT', url, { titulo: 'Cambio tarde' });
    expect(tarde.statusCode).toBe(409);
    expect(tarde.json().error.code).toBe('no_editable');
    expect((await call(ids.enlace, 'POST', `${url}/enviar`)).statusCode).toBe(409);
  });
});

describe('actividades: cuatro ojos', () => {
  it('rechazar exige motivo; el autor nunca revisa la suya aunque luego sea admin; aprobar emite actividad_aprobada', async () => {
    const { ids, call } = await setup();
    const propose = async () => ActivityResponse.parse((await call(ids.enlace, 'POST', '/api/entidad/actividades/propuesta', IDEA)).json()).actividad;
    const a = await propose();
    const b = await propose();
    const rev = (id: string) => `/api/revision/actividades/${id}`;

    expect((await call(U.diana, 'POST', rev(a.id), { decision: 'aprueba' })).json().error.code).toBe('no_revisable');
    await call(ids.enlace, 'POST', `/api/entidad/actividades/${a.id}/enviar`);
    await call(ids.enlace, 'POST', `/api/entidad/actividades/${b.id}/enviar`);

    expect((await call(ids.enlace2, 'POST', rev(a.id), { decision: 'aprueba' })).statusCode).toBe(403);
    expect((await call(U.marta, 'POST', rev(a.id), { decision: 'aprueba' })).statusCode).toBe(403);

    // El autor pasa a ser del equipo del programa: sigue sin poder aprobar lo suyo ni verlo en su bandeja.
    await t.deps.repos.db.execute(`update users set rol = 'admin' where id = '${ids.enlace}'`);
    const propio = await call(ids.enlace, 'POST', rev(a.id), { decision: 'aprueba' });
    expect(propio.statusCode).toBe(403);
    expect(propio.json().error.code).toBe('mismo_autor');
    expect(ActivitiesResponse.parse((await call(ids.enlace, 'GET', '/api/revision/actividades')).json()).actividades).toEqual([]);

    const pend = ActivitiesResponse.parse((await call(U.diana, 'GET', '/api/revision/actividades')).json()).actividades;
    expect(pend.map((x) => x.id).sort()).toEqual([a.id, b.id].sort());

    expect((await call(U.carlos, 'POST', rev(b.id), { decision: 'rechaza' })).json().error.code).toBe('datos_invalidos');
    const rech = ActivityResponse.parse((await call(U.carlos, 'POST', rev(b.id), { decision: 'rechaza', motivo: 'Falta cómo se mide' })).json()).actividad;
    expect(rech).toMatchObject({ estado: 'rechazada', motivoRechazo: 'Falta cómo se mide', revisadaPor: { id: U.carlos } });

    const ok = ActivityResponse.parse((await call(U.diana, 'POST', rev(a.id), { decision: 'aprueba' })).json()).actividad;
    expect(ok).toMatchObject({ estado: 'aprobada', motivoRechazo: null, revisadaPor: { id: U.diana, nombre: 'Diana Castro' } });
    expect((await call(U.carlos, 'POST', rev(a.id), { decision: 'aprueba' })).statusCode).toBe(409);
    expect(await t.deps.repos.eventPayloads(ids.enlace, 'actividad_aprobada')).toEqual([expect.objectContaining({ activityId: a.id })]);
    expect(await t.deps.repos.eventPayloads(ids.enlace, 'actividad_rechazada')).toHaveLength(1);
  });
});

describe('actividades: asistencia', () => {
  it('servidores ven solo las aprobadas de su entidad y marcan asistencia una vez (XP una vez)', async () => {
    const { ids, call } = await setup();
    const propose = async () => ActivityResponse.parse((await call(ids.enlace, 'POST', '/api/entidad/actividades/propuesta', IDEA)).json()).actividad;
    const a = await propose();
    const borrador = await propose();
    await call(ids.enlace, 'POST', `/api/entidad/actividades/${a.id}/enviar`);
    await call(U.diana, 'POST', `/api/revision/actividades/${a.id}`, { decision: 'aprueba' });

    expect(ActivitiesResponse.parse((await call(U.laura, 'GET', '/api/me/actividades')).json()).actividades.map((x) => x.id)).toEqual([a.id]);
    expect(ActivitiesResponse.parse((await call(ids.servidorOtra, 'GET', '/api/me/actividades')).json()).actividades).toEqual([]);

    const url = `/api/me/actividades/${a.id}/asisti`;
    const r = await call(U.laura, 'POST', url);
    expect(r.statusCode).toBe(200);
    expect(ActivityResponse.parse(r.json()).actividad.asistentes).toBe(1);
    const otra = await call(U.laura, 'POST', url);
    expect(otra.statusCode).toBe(409);
    expect(otra.json().error.code).toBe('ya_asistio');
    expect(ActivityResponse.parse((await call(U.andres, 'POST', url)).json()).actividad.asistentes).toBe(2);

    expect((await call(ids.servidorOtra, 'POST', url)).statusCode).toBe(404);
    expect((await call(U.laura, 'POST', `/api/me/actividades/${borrador.id}/asisti`)).statusCode).toBe(404);

    const xp = await t.deps.repos.xpEntries(U.laura);
    expect(xp.map((x) => ({ motivo: x.motivo, xp: x.xp, refId: x.refId }))).toEqual([{ motivo: 'actividad_asistida', xp: XP_REGLAS.actividad_asistida, refId: a.id }]);
    expect(await t.deps.repos.eventPayloads(U.laura, 'actividad_asistida')).toEqual([{ activityId: a.id }]);
  });
});

describe('actividades: IA caída', () => {
  it('el enlace recibe un borrador a mano para llenar; no se envía hasta completarlo', async () => {
    const { ids, call } = await setup({
      propose: async () => {
        throw new Error('IA caída');
      },
    });
    const r = await call(ids.enlace, 'POST', '/api/entidad/actividades/propuesta', { ...IDEA, habilidad: 'tecnica' });
    expect(r.statusCode).toBe(201);
    const a = ActivityResponse.parse(r.json()).actividad;
    expect(a).toMatchObject({ propuestaIa: false, estado: 'borrador', habilidad: 'tecnica', objetivo: PENDIENTE, pasos: [PENDIENTE], comoSeMide: PENDIENTE });

    const url = `/api/entidad/actividades/${a.id}`;
    const pend = await call(ids.enlace, 'POST', `${url}/enviar`);
    expect(pend.statusCode).toBe(409);
    expect(pend.json().error).toMatchObject({ code: 'campos_por_completar', details: { campos: expect.arrayContaining(['objetivo', 'pasos', 'comoSeMide']) } });

    await call(ids.enlace, 'PUT', url, { objetivo: 'Recargar energía', pasos: ['Caminar', 'Respirar'], comoSeMide: 'Asistencia' });
    expect(ActivityResponse.parse((await call(ids.enlace, 'POST', `${url}/enviar`)).json()).actividad.estado).toBe('en_revision');
  });

  it('si la IA devuelve campos inválidos también se arma a mano', async () => {
    const { ids, call } = await setup({ propose: async () => ({ titulo: '' }) as never });
    const a = ActivityResponse.parse((await call(ids.enlace, 'POST', '/api/entidad/actividades/propuesta', IDEA)).json()).actividad;
    expect(a.propuestaIa).toBe(false);
  });
});
