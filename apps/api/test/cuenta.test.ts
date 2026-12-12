import { afterEach, describe, expect, it } from 'vitest';
import { AdminListUsersResponse, AdminResendInvitationResponse, AuthMeResponse, MeActivateResponse, MyAttemptsResponse } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { INVITATION_TTL_MS } from '../src/domain/access';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const call = (cookie: string | null, method: 'GET' | 'POST', url: string, payload?: object) =>
  t.app.inject({ method, url, ...(cookie ? { headers: { cookie } } : {}), ...(payload ? { payload } : {}) });

describe('activar cuenta (M03/D02)', () => {
  it('guarda nombre y canal solo con autorización de datos; authMe dice si está activada', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    expect(AuthMeResponse.parse((await call(laura, 'GET', '/api/auth/me')).json()).cuentaActivada).toBe(false);
    const sin = await call(laura, 'POST', '/api/me/activar', { nombre: 'Laura Gómez', canal: 'virtual', autorizaDatos: false });
    expect(sin.statusCode).toBe(400);
    const r = await call(laura, 'POST', '/api/me/activar', { nombre: '  Laura G. ', canal: 'virtual', autorizaDatos: true });
    expect(r.statusCode).toBe(200);
    const body = MeActivateResponse.parse(r.json());
    expect(body.usuario).toMatchObject({ nombre: 'Laura G.', canal: 'virtual', email: SEED.emails.laura });
    expect(AuthMeResponse.parse((await call(laura, 'GET', '/api/auth/me')).json())).toMatchObject({ cuentaActivada: true, usuario: { nombre: 'Laura G.' } });
    expect((await call(null, 'POST', '/api/me/activar', { nombre: 'x', canal: 'virtual', autorizaDatos: true })).statusCode).toBe(401);
  });
});

describe('GET /me/attempts', () => {
  it('lista mis prácticas con estado y enlace a la devolución; la nota solo si la validó una persona', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const marta = await login(t, SEED.emails.marta);
    const ids: string[] = [];
    for (const caseId of [SEED.cases.empatia, SEED.cases.claridad]) {
      const s = (await call(laura, 'POST', '/api/practice/start', { caseId })).json();
      await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto: 'Entiendo, le explico el primer paso. ¿Alguna duda?' });
      await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`);
      t.clock.now = new Date(t.clock.now.getTime() + 60_000);
      ids.push(s.attempt.id);
    }
    await call(marta, 'POST', `/api/reviews/${ids[0]}`, { decision: 'confirma' });
    const { intentos } = MyAttemptsResponse.parse((await call(laura, 'GET', '/api/me/attempts')).json());
    expect(intentos.map((i) => [i.attemptId, i.estado, i.validado])).toEqual([
      [ids[1], 'en_revision', false],
      [ids[0], 'validado', true],
    ]);
    expect(intentos[0]!.totalFinal).toBeNull();
    expect(intentos[1]!.validadoPor).toEqual({ id: SEED.users.marta, nombre: 'Marta Peña' });
    expect(intentos[1]!.devolucion).toBe(`/api/me/feedback/${ids[0]}`);
    expect(intentos[1]!.caso?.id).toBe(SEED.cases.empatia);
    expect(MyAttemptsResponse.parse((await call(marta, 'GET', '/api/me/attempts')).json()).intentos).toEqual([]);
  });
});

describe('invitaciones', () => {
  it('estadoAcceso en la lista; reenviar renueva el plazo y no aplica a quien ya entró', async () => {
    t = await makeApp();
    let carlos = await login(t, SEED.emails.carlos);
    const created = (await call(carlos, 'POST', '/api/admin/users', { email: 'nuevo@tramites.example', nombre: 'Nuevo Servidor', canal: 'presencial' })).json();
    const id = created.usuario.id as string;
    const list = async () => AdminListUsersResponse.parse((await call(carlos, 'GET', '/api/admin/users')).json()).usuarios;
    expect((await list()).find((u) => u.id === id)!.estadoAcceso).toBe('por_activar');
    expect((await list()).find((u) => u.id === SEED.users.carlos)!.estadoAcceso).toBe('activo');

    t.clock.now = new Date(t.clock.now.getTime() + INVITATION_TTL_MS + 60_000);
    carlos = await login(t, SEED.emails.carlos); // la sesión dura 12 h
    expect((await list()).find((u) => u.id === id)!.estadoAcceso).toBe('vencido');
    const sent = t.outbox.length;
    const r = await call(carlos, 'POST', `/api/admin/users/${id}/reenviar`);
    expect(r.statusCode).toBe(200);
    expect(AdminResendInvitationResponse.parse(r.json())).toMatchObject({ invitacionEnviada: true, estadoAcceso: 'por_activar' });
    expect(t.outbox.length).toBe(sent + 1);
    expect((await list()).find((u) => u.id === id)!.estadoAcceso).toBe('por_activar');

    expect((await call(carlos, 'POST', `/api/admin/users/${SEED.users.carlos}/reenviar`)).json().error.code).toBe('ya_activo');
    expect((await call(carlos, 'POST', `/api/admin/users/${SEED.users.julia}/reenviar`)).statusCode).toBe(404);
    const marta = await login(t, SEED.emails.marta);
    expect((await call(marta, 'POST', `/api/admin/users/${id}/reenviar`)).statusCode).toBe(403);
  });
});
