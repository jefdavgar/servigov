import { describe, expect, it } from 'vitest';
import { HealthResponse } from '@servigov/contracts';
import { buildApp } from '../src/app';
import { EnvSchema } from '../src/env';

describe('api', () => {
  it('GET /api/health responde según el contrato', async () => {
    const app = await buildApp({ env: EnvSchema.parse({ NODE_ENV: 'test' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({ ok: true, version: '0.0.0' });
    const missing = await app.inject({ method: 'GET', url: '/api/nada' });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('env: todo opcional en desarrollo, vacíos como no definidos, obligatorio en producción', () => {
    const dev = EnvSchema.parse({ DATABASE_URL: '', PORT: '9000' });
    expect(dev.DATABASE_URL).toBeUndefined();
    expect(dev.PORT).toBe(9000);
    expect(EnvSchema.safeParse({ NODE_ENV: 'production' }).success).toBe(false);
  });
});
