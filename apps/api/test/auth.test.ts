import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AdminCreateUserResponse, AdminListUsersResponse, AuthCodeResponse, AuthMeResponse, AuthVerifyResponse } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { CODE_TTL_MS, MAX_CODE_ATTEMPTS } from '../src/domain/login-code';
import { lastCode, login, makeApp, sessionCookie, type TestApp } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await makeApp();
});
afterEach(() => t.close());

const code = (email: string) => t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { email } });
const verify = (email: string, codigo: string) =>
  t.app.inject({ method: 'POST', url: '/api/auth/verify', payload: { email, codigo } });
const E = SEED.emails;

describe('POST /api/auth/code y /verify', () => {
  it('flujo feliz: código por correo, cookie httpOnly firmada, primera vez y luego no', async () => {
    const r = await code(E.laura);
    expect(AuthCodeResponse.parse(r.json()).enviado).toBe(true);
    expect(t.outbox).toHaveLength(1);
    const v = await verify(E.laura, lastCode(t.outbox, E.laura));
    expect(v.statusCode).toBe(200);
    expect(AuthVerifyResponse.parse(v.json())).toMatchObject({ primeraVez: true, usuario: { id: SEED.users.laura } });
    const cookie = v.cookies.find((c) => c.name === 'sg_sesion')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.value).not.toBe(SEED.users.laura);
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: `sg_sesion=${encodeURIComponent(cookie.value)}` } });
    expect(AuthMeResponse.parse(me.json()).usuario.email).toBe(E.laura);

    t.clock.now = new Date(t.clock.now.getTime() + 120_000);
    await code(E.laura);
    const again = await verify(E.laura, lastCode(t.outbox, E.laura));
    expect(again.json().primeraVez).toBe(false);
  });

  it('el código guardado es un hash, nunca el código', async () => {
    await code(E.laura);
    const stored = await t.deps.repos.latestLoginCode(SEED.users.laura);
    expect(stored?.codigoHash).not.toContain(lastCode(t.outbox, E.laura));
  });

  it('correo desconocido: misma respuesta y no se envía nada', async () => {
    const r = await code('nadie@tramites.example');
    expect(r.statusCode).toBe(200);
    expect(r.json().enviado).toBe(true);
    expect(t.outbox).toHaveLength(0);
    expect((await verify('nadie@tramites.example', '123456')).json().error.code).toBe('codigo_incorrecto');
  });

  it('código vencido', async () => {
    await code(E.laura);
    t.clock.now = new Date(t.clock.now.getTime() + CODE_TTL_MS + 1000);
    const r = await verify(E.laura, lastCode(t.outbox, E.laura));
    expect(r.statusCode).toBe(400);
    expect(r.json().error.code).toBe('codigo_vencido');
  });

  it('código usado no sirve dos veces', async () => {
    await code(E.laura);
    const c = lastCode(t.outbox, E.laura);
    expect((await verify(E.laura, c)).statusCode).toBe(200);
    const r = await verify(E.laura, c);
    expect(r.json().error.code).toBe('codigo_usado');
  });

  it('código erróneo descuenta intentos y al límite bloquea incluso el correcto', async () => {
    await code(E.laura);
    const good = lastCode(t.outbox, E.laura);
    const bad = good === '000000' ? '111111' : '000000';
    const first = await verify(E.laura, bad);
    expect(first.json().error).toMatchObject({ code: 'codigo_incorrecto', details: { intentosRestantes: MAX_CODE_ATTEMPTS - 1 } });
    for (let i = 1; i < MAX_CODE_ATTEMPTS - 1; i++) await verify(E.laura, bad);
    const last = await verify(E.laura, bad);
    expect(last.statusCode).toBe(429);
    expect((await verify(E.laura, good)).json().error.code).toBe('demasiados_intentos');
  });

  it('no reenvía otro código antes de 60 s', async () => {
    await code(E.laura);
    await code(E.laura);
    expect(t.outbox).toHaveLength(1);
  });

  it('cerrar sesión borra la cookie', async () => {
    const r = await t.app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(r.json()).toEqual({ ok: true });
    expect(r.cookies.find((c) => c.name === 'sg_sesion')?.value).toBe('');
  });
});

describe('guardas por rol y /api/admin/users', () => {
  it('sin sesión 401; servidor y mentora 403; admin entra', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/admin/users' })).statusCode).toBe(401);
    for (const email of [E.laura, E.marta, E.diana]) {
      const cookie = await login(t, email);
      const r = await t.app.inject({ method: 'GET', url: '/api/admin/users', headers: { cookie } });
      expect(r.statusCode).toBe(403);
      expect(r.json().error.code).toBe('sin_permiso');
    }
    const admin = await login(t, E.carlos);
    const r = await t.app.inject({ method: 'GET', url: '/api/admin/users?rol=servidor', headers: { cookie: admin } });
    const list = AdminListUsersResponse.parse(r.json()).usuarios;
    expect(list.map((u) => u.nombre)).toEqual(['Andrés Rincón', 'Laura Gómez']);
    expect(list[0]!.mentora).toEqual({ id: SEED.users.marta, nombre: 'Marta Peña' });
    // Solo su entidad: la mentora de otra entidad no aparece.
    const all = AdminListUsersResponse.parse((await t.app.inject({ method: 'GET', url: '/api/admin/users', headers: { cookie: admin } })).json());
    expect(all.usuarios.some((u) => u.id === SEED.users.julia)).toBe(false);
  });

  it('alta con invitación, inscripción a la ruta y validaciones', async () => {
    const admin = await login(t, E.carlos);
    const post = (payload: object) => t.app.inject({ method: 'POST', url: '/api/admin/users', headers: { cookie: admin }, payload });
    const r = await post({ email: 'Nuevo.Servidor@tramites.example', nombre: 'Nuevo Servidor', canal: 'presencial', mentorId: SEED.users.marta });
    expect(r.statusCode).toBe(201);
    const body = AdminCreateUserResponse.parse(r.json());
    expect(body).toMatchObject({ invitacionEnviada: true, usuario: { rol: 'servidor', entityId: SEED.entity, email: 'nuevo.servidor@tramites.example' } });
    expect(t.outbox.at(-1)?.to).toBe('nuevo.servidor@tramites.example');
    expect((await t.deps.repos.activeEnrollment(body.usuario.id))?.route.id).toBe(SEED.route);

    expect((await post({ email: E.laura, nombre: 'X', canal: 'virtual' })).json().error.code).toBe('correo_existente');
    expect((await post({ email: 'otro@tramites.example', nombre: 'X', canal: 'virtual', mentorId: SEED.users.julia })).json().error.code).toBe('mentora_invalida');
    expect((await post({ email: 'malo', nombre: 'X', canal: 'virtual' })).json().error.code).toBe('datos_invalidos');

    // La persona invitada entra con código.
    const cookie = await login(t, 'nuevo.servidor@tramites.example');
    expect((await t.app.inject({ method: 'GET', url: '/api/me/route', headers: { cookie } })).statusCode).toBe(200);
  });

  it('enlace: invita y lista a los de su entidad, solo servidores; no revisa prácticas ni certificados', async () => {
    const enlace = await t.deps.repos.createUser({ entityId: SEED.entity, email: 'elena@tramites.example', nombre: 'Elena Enlace', rol: 'enlace', canal: 'presencial', mentorId: null });
    const cookie = sessionCookie(t.app, enlace.id, t.clock.now);
    const call = (method: 'GET' | 'POST', url: string, payload?: object) => t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

    const list = AdminListUsersResponse.parse((await call('GET', '/api/admin/users')).json()).usuarios;
    expect(list.every((u) => u.entityId === SEED.entity)).toBe(true);
    expect((await call('GET', `/api/admin/users?entityId=${SEED.otherEntity}`)).statusCode).toBe(403);
    expect((await call('GET', `/api/admin/users?entityId=${SEED.entity}`)).statusCode).toBe(200);

    const alta = await call('POST', '/api/admin/users', { email: 'nuevo@tramites.example', nombre: 'Nuevo', canal: 'presencial' });
    expect(alta.statusCode).toBe(201);
    expect(AdminCreateUserResponse.parse(alta.json()).usuario).toMatchObject({ rol: 'servidor', entityId: SEED.entity });
    for (const rol of ['admin', 'contenido', 'mentora', 'enlace']) {
      const r = await call('POST', '/api/admin/users', { email: `${rol}@tramites.example`, nombre: 'X', canal: 'presencial', rol });
      expect(r.statusCode).toBe(403);
      expect(r.json().error.code).toBe('rol_no_permitido');
    }
    const id = AdminCreateUserResponse.parse(alta.json()).usuario.id;
    expect((await call('POST', `/api/admin/users/${id}/reenviar`)).statusCode).toBe(200);
    expect((await call('POST', `/api/admin/users/${SEED.users.julia}/reenviar`)).statusCode).toBe(404);

    expect((await call('GET', '/api/reviews?status=pending')).statusCode).toBe(403);
    expect((await call('POST', `/api/reviews/${SEED.users.laura}`, { decision: 'confirma' })).statusCode).toBe(403);
    expect((await call('POST', `/api/certificates/${SEED.route}`)).statusCode).toBe(403);
    expect((await call('GET', `/api/certificates/${SEED.route}`)).statusCode).toBe(403);
  });

  it('admin (programa): su entidad por defecto y cualquier otra con ?entityId=', async () => {
    const admin = await login(t, E.carlos);
    const get = (url: string, cookie = admin) => t.app.inject({ method: 'GET', url, headers: { cookie } });
    const otra = AdminListUsersResponse.parse((await get(`/api/admin/users?entityId=${SEED.otherEntity}`)).json()).usuarios;
    expect(otra.map((u) => u.id)).toEqual([SEED.users.julia]);
    expect((await get('/api/admin/users?entityId=00000000-0000-4000-8000-0000000000ff')).json().error.code).toBe('entidad_no_encontrada');
    expect((await get('/api/admin/users?entityId=no-es-un-id')).statusCode).toBe(404);

    expect((await get(`/api/admin/cases?entityId=${SEED.otherEntity}`)).statusCode).toBe(200);
    const diana = await login(t, E.diana);
    expect((await get('/api/admin/cases', diana)).statusCode).toBe(200);
    expect((await get(`/api/admin/cases?entityId=${SEED.otherEntity}`, diana)).statusCode).toBe(403);
  });
});
