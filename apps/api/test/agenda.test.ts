import { afterEach, describe, expect, it } from 'vitest';
import { EntidadSesionesResponse, MisSesionesResponse, AgendaSemanaResponse, SesionResponse, type Role, type SesionAgenda } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { makeApp, sessionCookie, type TestApp } from './helpers';

let t: TestApp;
afterEach(() => t?.close());

const U = SEED.users;

// El reloj de las pruebas: sábado 12-dic-2026, 10:00 en Bogotá.
async function setup(envOver: Record<string, string> = {}) {
  t = await makeApp({}, envOver);
  const nuevo = async (email: string, rol: Role, entityId: string = SEED.entity) =>
    (await t.deps.repos.createUser({ entityId, email, nombre: email.split('@')[0]!, rol, canal: 'presencial', mentorId: null })).id;
  const ids = {
    ana: await nuevo('ana@tramites.example', 'servidor'),
    beto: await nuevo('beto@tramites.example', 'servidor'),
    otra: await nuevo('oscar@movilidad.example', 'servidor', SEED.otherEntity),
    enlaceOtra: await nuevo('olga@movilidad.example', 'enlace', SEED.otherEntity),
  };
  const paula = (await t.deps.repos.findUserByEmail('paula.ortiz@tramites.example'))!.id;
  const call = (who: string | null, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    t.app.inject({ method, url, ...(who ? { headers: { cookie: sessionCookie(t.app, who, t.clock.now) } } : {}), ...(payload ? { payload } : {}) });
  const reservar = async (who: string, fecha: string, hora: string) => call(who, 'POST', '/api/me/agenda', { fecha, hora });
  return { ids, paula, call, reservar };
}

const sesion = (r: { json(): unknown }): SesionAgenda => SesionResponse.parse(r.json()).sesion;
const code = (r: { json(): unknown }) => (r.json() as { error: { code: string } }).error.code;

describe('agenda: permisos', () => {
  it('el servidor agenda lo suyo; el enlace y el admin ven la entidad; los demás roles, nada', async () => {
    const { ids, paula, call } = await setup();
    expect((await call(null, 'GET', '/api/me/agenda')).statusCode).toBe(401);
    expect((await call(null, 'GET', '/api/entidad/agenda')).statusCode).toBe(401);
    for (const who of [paula, U.carlos, U.marta, U.diana]) {
      expect((await call(who, 'GET', '/api/me/agenda')).statusCode).toBe(403);
      expect((await call(who, 'POST', '/api/me/agenda', { fecha: '2026-12-15', hora: '07:00' })).statusCode).toBe(403);
    }
    for (const who of [ids.ana, U.marta, U.diana]) expect((await call(who, 'GET', '/api/entidad/agenda')).statusCode).toBe(403);
    for (const who of [paula, U.carlos]) expect((await call(who, 'GET', '/api/entidad/agenda')).statusCode).toBe(200);
  });
});

describe('agenda: agendar las 3 sesiones', () => {
  it('semana con festivo, tres sesiones en orden, una por día y no una cuarta', async () => {
    const { ids, call, reservar } = await setup();
    const sem = AgendaSemanaResponse.parse((await call(ids.ana, 'GET', '/api/me/agenda/semana?desde=2026-12-21')).json());
    expect(sem).toMatchObject({ hoy: '2026-12-12', lunes: '2026-12-21', requeridas: 3 });
    expect(sem.dias.map((d) => d.habil)).toEqual([true, true, true, true, false]); // viernes 25 festivo
    expect(sem.dias[0]!.franjas).toHaveLength(6);
    // La semana de hoy (sábado) empieza el lunes 14.
    expect(AgendaSemanaResponse.parse((await call(ids.ana, 'GET', '/api/me/agenda/semana')).json()).lunes).toBe('2026-12-14');

    expect(sesion(await reservar(ids.ana, '2026-12-15', '08:30'))).toMatchObject({ numero: 1, fecha: '2026-12-15', hora: '08:30', estado: 'agendada', userId: ids.ana });
    expect(code(await reservar(ids.ana, '2026-12-15', '15:00'))).toBe('mismo_dia');
    expect(code(await reservar(ids.ana, '2026-12-14', '15:00'))).toBe('fuera_de_orden');
    expect(code(await reservar(ids.ana, '2026-12-16', '09:00'))).toBe('datos_invalidos') // la hora fuera de las franjas ni entra;
    expect(code(await reservar(ids.ana, '2026-12-19', '07:00'))).toBe('dia_no_habil');
    expect(code(await reservar(ids.ana, '2026-12-25', '07:00'))).toBe('dia_no_habil');
    expect(sesion(await reservar(ids.ana, '2026-12-17', '07:00')).numero).toBe(2);
    expect(sesion(await reservar(ids.ana, '2026-12-22', '15:00')).numero).toBe(3);
    const cuarta = await reservar(ids.ana, '2026-12-23', '07:00');
    expect([cuarta.statusCode, code(cuarta)]).toEqual([409, 'ya_completo']);

    const mias = MisSesionesResponse.parse((await call(ids.ana, 'GET', '/api/me/agenda')).json());
    expect(mias.sesiones.map((s) => [s.numero, s.fecha])).toEqual([[1, '2026-12-15'], [2, '2026-12-17'], [3, '2026-12-22']]);
    // El cupo se ve en la semana.
    const s2 = AgendaSemanaResponse.parse((await call(ids.beto, 'GET', '/api/me/agenda/semana?desde=2026-12-15')).json());
    expect(s2.dias[1]!.franjas.find((f) => f.hora === '08:30')).toMatchObject({ libres: 19, estado: 'libre' });
  });

  it('nada en el pasado: ni la franja que ya empezó hoy', async () => {
    const { ids, reservar } = await setup();
    t.clock.now = new Date('2026-12-15T15:00:00.000Z'); // martes 10:00 Bogotá
    expect(code(await reservar(ids.ana, '2026-12-15', '08:30'))).toBe('en_el_pasado');
    expect(code(await reservar(ids.ana, '2026-12-15', '10:00'))).toBe('en_el_pasado');
    expect(sesion(await reservar(ids.ana, '2026-12-15', '11:30')).numero).toBe(1);
  });

  it('cupo por franja: con 1 cupo, la segunda persona no entra y al cancelar el cupo vuelve', async () => {
    const { ids, call, reservar } = await setup({ AGENDA_CUPO: '1' });
    const a = sesion(await reservar(ids.ana, '2026-12-15', '10:00'));
    const b = await reservar(ids.beto, '2026-12-15', '10:00');
    expect([b.statusCode, code(b)]).toEqual([409, 'sin_cupo']);
    expect(sesion(await reservar(ids.beto, '2026-12-15', '11:30')).numero).toBe(1);
    expect((await call(ids.ana, 'POST', `/api/me/agenda/${a.id}/cancelar`)).statusCode).toBe(200);
    expect((await reservar(ids.otra, '2026-12-15', '10:00')).statusCode).toBe(201);
  });

  it('reprogramar conserva el número y respeta el orden, el día y el cupo; cancelar libera el número', async () => {
    const { ids, call, reservar } = await setup();
    const s1 = sesion(await reservar(ids.ana, '2026-12-15', '08:30'));
    const s2 = sesion(await reservar(ids.ana, '2026-12-17', '08:30'));
    const mover = (id: string, fecha: string, hora: string) => call(ids.ana, 'PUT', `/api/me/agenda/${id}`, { fecha, hora });

    expect(sesion(await mover(s1.id, '2026-12-16', '15:00'))).toMatchObject({ id: s1.id, numero: 1, fecha: '2026-12-16', hora: '15:00' });
    expect(code(await mover(s1.id, '2026-12-18', '07:00'))).toBe('fuera_de_orden'); // después de la 2
    expect(code(await mover(s1.id, '2026-12-17', '07:00'))).toBe('mismo_dia'); // el día de la 2
    expect(code(await mover(s2.id, '2026-12-16', '11:30'))).toBe('mismo_dia');
    expect(code(await mover(s2.id, '2026-12-15', '11:30'))).toBe('fuera_de_orden'); // antes de la 1
    expect((await mover(s2.id, '2026-12-17', '08:30')).statusCode).toBe(200); // misma franja: no se cuenta contra sí misma
    expect(code(await mover('no-es-un-uuid', '2026-12-18', '07:00'))).toBe('no_encontrada');

    // Cancelar la 1: la nueva toma el número 1 y debe ir antes de la 2.
    expect(sesion(await call(ids.ana, 'POST', `/api/me/agenda/${s1.id}/cancelar`)).estado).toBe('cancelada');
    expect(MisSesionesResponse.parse((await call(ids.ana, 'GET', '/api/me/agenda')).json()).sesiones.map((s) => s.numero)).toEqual([2]);
    expect(code(await reservar(ids.ana, '2026-12-18', '07:00'))).toBe('fuera_de_orden');
    expect(sesion(await reservar(ids.ana, '2026-12-16', '07:00')).numero).toBe(1);
  });

  it('lo ajeno no existe y lo que ya pasó no se toca', async () => {
    const { ids, call, reservar } = await setup();
    const s = sesion(await reservar(ids.ana, '2026-12-15', '08:30'));
    expect((await call(ids.beto, 'POST', `/api/me/agenda/${s.id}/cancelar`)).statusCode).toBe(404);
    expect((await call(ids.beto, 'PUT', `/api/me/agenda/${s.id}`, { fecha: '2026-12-16', hora: '07:00' })).statusCode).toBe(404);
    t.clock.now = new Date('2026-12-15T14:00:00.000Z'); // martes 9:00: la sesión de las 8:30 ya empezó
    const r = await call(ids.ana, 'POST', `/api/me/agenda/${s.id}/cancelar`);
    expect([r.statusCode, code(r)]).toEqual([409, 'sesion_pasada']);
  });
});

describe('agenda: vista de la entidad', () => {
  it('el enlace ve solo su entidad: quién agendó, quién no y los completos', async () => {
    const { ids, paula, call, reservar } = await setup();
    for (const [f, h] of [['2026-12-15', '07:00'], ['2026-12-17', '10:00'], ['2026-12-22', '13:30']] as const) await reservar(ids.ana, f, h);
    await reservar(ids.beto, '2026-12-15', '07:00');
    await reservar(ids.otra, '2026-12-15', '07:00'); // de la otra entidad

    const r = EntidadSesionesResponse.parse((await call(paula, 'GET', '/api/entidad/agenda')).json());
    expect(r.entityId).toBe(SEED.entity);
    expect(r.entidades).toEqual([]);
    const por = (nombre: string) => r.servidores.find((s) => s.nombre === nombre)!;
    expect(por('ana').sesiones).toHaveLength(3);
    expect(por('beto').sesiones).toEqual([{ numero: 1, fecha: '2026-12-15', hora: '07:00' }]);
    expect(r.servidores.some((s) => s.nombre === 'oscar')).toBe(false);
    // Laura (de la siembra) tiene una; Andrés ninguna.
    expect(por('Laura Gómez').sesiones).toHaveLength(1);
    expect(por('Andrés Rincón').sesiones).toHaveLength(0);
    expect(r.resumen).toEqual({ servidores: 4, completos: 1, enCurso: 2, sinAgendar: 1, sesiones: 5 });
    const dia15 = r.dias.find((d) => d.fecha === '2026-12-15')!;
    expect(dia15.sesiones.map((x) => x.servidor.nombre).sort()).toEqual(['ana', 'beto']);

    // Pedir otra entidad: 403. La otra entidad solo se ve a sí misma.
    expect((await call(paula, 'GET', `/api/entidad/agenda?entityId=${SEED.otherEntity}`)).statusCode).toBe(403);
    const o = EntidadSesionesResponse.parse((await call(ids.enlaceOtra, 'GET', '/api/entidad/agenda')).json());
    expect(o.entityId).toBe(SEED.otherEntity);
    expect(o.servidores.map((s) => s.nombre)).toEqual(['oscar']);
    expect(o.dias.flatMap((d) => d.sesiones).map((x) => x.servidor.nombre)).toEqual(['oscar']);
  });

  it('el admin ve todas las entidades, o una con ?entityId=', async () => {
    const { ids, call, reservar } = await setup();
    await reservar(ids.ana, '2026-12-15', '07:00');
    await reservar(ids.otra, '2026-12-16', '07:00');
    const todas = EntidadSesionesResponse.parse((await call(U.carlos, 'GET', '/api/entidad/agenda')).json());
    expect(todas.entityId).toBeNull();
    expect(todas.entidades.map((e) => e.id).sort()).toEqual([SEED.entity, SEED.otherEntity].sort());
    expect(todas.servidores.map((s) => s.nombre)).toContain('oscar');
    expect(todas.servidores.map((s) => s.nombre)).toContain('ana');
    const una = EntidadSesionesResponse.parse((await call(U.carlos, 'GET', `/api/entidad/agenda?entityId=${SEED.otherEntity}`)).json());
    expect(una.servidores.map((s) => s.nombre)).toEqual(['oscar']);
  });
});
