import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EnvSchema } from '../src/env';
import { makeApp, type TestApp } from './helpers';

let t: TestApp | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const DEMO = 'carlos.ruiz@tramites.example';

describe('DEMO_CODIGO', () => {
  it('las cuentas ficticias de la demo entran con el código fijo', async () => {
    t = await makeApp({}, { DEMO_CODIGO: '246810' });
    await t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { email: DEMO } });
    expect(t.outbox.at(-1)?.text).toContain('246810');
    const res = await t.app.inject({ method: 'POST', url: '/api/auth/verify', payload: { email: DEMO, codigo: '246810' } });
    expect(res.statusCode).toBe(200);
  });

  it('sin DEMO_CODIGO el código es aleatorio', async () => {
    t = await makeApp();
    await t.app.inject({ method: 'POST', url: '/api/auth/code', payload: { email: DEMO } });
    expect(t.outbox.at(-1)?.text).not.toContain('246810');
  });

  it('solo acepta 6 dígitos', () => {
    expect(EnvSchema.safeParse({ DEMO_CODIGO: '12ab56' }).success).toBe(false);
  });
});

describe('producción', () => {
  it('Claude es opcional: sin ANTHROPIC_API_KEY la IA queda simulada', () => {
    const r = EnvSchema.safeParse({ NODE_ENV: 'production', DATABASE_URL: 'postgres://x', SESSION_SECRET: 's'.repeat(40) });
    expect(r.success).toBe(true);
  });
});

describe('WEB_DIST', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sg-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>web</title>');
  writeFileSync(join(dir, 'assets', 'a.js'), 'console.log(1)');
  writeFileSync(join(tmpdir(), 'sg-fuera.txt'), 'secreto');

  it('sirve archivos, cae a index.html en rutas de la SPA y no sale de la carpeta', async () => {
    t = await makeApp({}, { WEB_DIST: dir });
    const js = await t.app.inject({ url: '/assets/a.js' });
    expect(js.statusCode).toBe(200);
    expect(js.headers['content-type']).toContain('javascript');
    expect(js.headers['cache-control']).toContain('immutable');
    const spa = await t.app.inject({ url: '/app/apoyo' });
    expect(spa.body).toContain('<title>web</title>');
    const fuera = await t.app.inject({ url: '/..%2Fsg-fuera.txt' });
    expect(fuera.body).not.toContain('secreto');
    const api = await t.app.inject({ url: '/api/no-existe' });
    expect(api.statusCode).toBe(404);
  });
});
