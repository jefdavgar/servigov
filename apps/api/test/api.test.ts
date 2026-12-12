import { describe, expect, it } from 'vitest';
import { HealthResponse } from '@servigov/contracts';
import { MyRouteResponse } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { EnvSchema } from '../src/env';
import { makeApp, sessionCookie } from './helpers';

describe('api', () => {
  it('GET /api/health responde según el contrato', async () => {
    const t = await makeApp();
    const app = t.app;
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({ ok: true, version: '0.0.0' });
    const missing = await app.inject({ method: 'GET', url: '/api/nada' });
    expect(missing.statusCode).toBe(404);
    await t.close();
  });

  it('GET /api/me/route exige sesión y devuelve la ruta sembrada según el contrato', async () => {
    const t = await makeApp();
    expect((await t.app.inject({ method: 'GET', url: '/api/me/route' })).statusCode).toBe(401);
    const cookie = sessionCookie(t.app, SEED.users.laura, t.clock.now);
    const res = await t.app.inject({ method: 'GET', url: '/api/me/route', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const r = MyRouteResponse.parse(res.json());
    expect(r.unidades).toHaveLength(5);
    expect(r.siguientePaso?.tipo).toBe('leccion');
    expect(r.avance).toBe(0);
    const forged = await t.app.inject({ method: 'GET', url: '/api/me/route', headers: { cookie: `sg_sesion=${SEED.users.laura}.9999999999999` } });
    expect(forged.statusCode).toBe(401);
    const mentora = sessionCookie(t.app, SEED.users.marta, t.clock.now);
    expect((await t.app.inject({ method: 'GET', url: '/api/me/route', headers: { cookie: mentora } })).statusCode).toBe(404);
    await t.close();
  });

  it('env: todo opcional en desarrollo, vacíos como no definidos, obligatorio en producción', () => {
    const dev = EnvSchema.parse({ DATABASE_URL: '', PORT: '9000' });
    expect(dev.DATABASE_URL).toBeUndefined();
    expect(dev.PORT).toBe(9000);
    expect(EnvSchema.safeParse({ NODE_ENV: 'production' }).success).toBe(false);
  });
});
