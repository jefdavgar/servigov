import { afterEach, describe, expect, it } from 'vitest';
import { SEED } from '@servigov/db';
import { EnvSchema } from '../src/env';
import { COMPOSIO_EXECUTE_URL, createMensajero, type FetchLike } from '../src/services/mensajeria';
import { PENDING_NOTICE_GAP_MS } from '../src/domain/notify';
import { login, makeApp, type TestApp } from './helpers';

const env = (e: Record<string, string>) => EnvSchema.parse(e);
const quiet = () => {
  const lines: string[] = [];
  return { lines, log: { info: (m: string) => lines.push(m), warn: (m: string) => lines.push(m), error: (_o: unknown, m: string) => lines.push(m) } };
};
const MSG = { to: 'ana@tramites.example', subject: 'Hola', text: 'Cuerpo' };

describe('Mensajero', () => {
  it('elige: composio con llave, smtp con SMTP_URL, consola solo en desarrollo, si no ninguna', () => {
    const { log } = quiet();
    expect(createMensajero(env({ NODE_ENV: 'test', COMPOSIO_API_KEY: 'k' }), { log }).variante).toBe('composio');
    expect(createMensajero(env({ NODE_ENV: 'test', SMTP_URL: 'smtp://localhost:2525' }), { log }).variante).toBe('smtp');
    expect(createMensajero(env({ NODE_ENV: 'development' }), { log }).variante).toBe('consola');
    expect(createMensajero(env({ NODE_ENV: 'test' }), { log }).variante).toBe('ninguna');
    expect(() => createMensajero(env({ NODE_ENV: 'test', MENSAJERIA: 'consola' }), { log })).toThrow(/solo se permite en desarrollo/);
    expect(() => createMensajero(env({ NODE_ENV: 'development', MENSAJERIA: 'smtp' }), { log })).toThrow(/SMTP_URL/);
  });

  it('composio: GMAIL_SEND_EMAIL con x-api-key, recipient_email/subject/body; error → false sin lanzar', async () => {
    const calls: { url: string; init: { headers: Record<string, string>; body: string } }[] = [];
    let reply: { ok: boolean; status: number; body: unknown } = { ok: true, status: 200, body: { data: {}, error: null, successful: true, log_id: 'l1' } };
    const fetch: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return { ok: reply.ok, status: reply.status, json: async () => reply.body };
    };
    const { lines, log } = quiet();
    const m = createMensajero(env({ NODE_ENV: 'production', DATABASE_URL: 'x', SESSION_SECRET: 's', ANTHROPIC_API_KEY: 'a', COMPOSIO_API_KEY: 'ck', COMPOSIO_USER_ID: 'u-1' }), { log, fetch });
    expect(await m.send(MSG)).toBe(true);
    expect(calls[0]!.url).toBe(COMPOSIO_EXECUTE_URL);
    expect(calls[0]!.init.headers['x-api-key']).toBe('ck');
    expect(JSON.parse(calls[0]!.init.body)).toEqual({ user_id: 'u-1', arguments: { recipient_email: MSG.to, subject: 'Hola', body: 'Cuerpo' } });

    reply = { ok: true, status: 200, body: { data: {}, error: 'no connected account', successful: false, log_id: 'l2' } };
    expect(await m.send(MSG)).toBe(false);
    reply = { ok: false, status: 401, body: {} };
    expect(await m.send(MSG)).toBe(false);
    const boom = createMensajero(env({ NODE_ENV: 'test', COMPOSIO_API_KEY: 'ck' }), { log, fetch: async () => Promise.reject(new Error('red')) });
    expect(await boom.send(MSG)).toBe(false);
    expect(lines.join('\n')).not.toMatch(/ck/);
  });

  it('consola: imprime el mensaje en desarrollo', async () => {
    const { lines, log } = quiet();
    expect(await createMensajero(env({ NODE_ENV: 'development' }), { log }).send(MSG)).toBe(true);
    expect(lines[0]).toMatch(/Para: ana@tramites.example/);
  });
});

describe('aviso «tienes N revisiones pendientes»', () => {
  let t: TestApp;
  afterEach(async () => t?.close());

  it('a la mentora del servidor tras cada práctica enviada, como mucho uno por hora; si el correo falla, la práctica sigue', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    const practice = async () => {
      const s = (await t.app.inject({ method: 'POST', url: '/api/practice/start', headers: { cookie: laura }, payload: { caseId: SEED.cases.empatia } })).json();
      await t.app.inject({ method: 'POST', url: `/api/practice/${s.attempt.id}/turn`, headers: { cookie: laura }, payload: { texto: 'Entiendo su molestia, le explico. ¿Alguna duda?' } });
      return t.app.inject({ method: 'POST', url: `/api/practice/${s.attempt.id}/finish`, headers: { cookie: laura } });
    };
    const notices = () => t.outbox.filter((m) => /revisi(ó|o)n(es)? pendiente/.test(m.subject));
    expect((await practice()).statusCode).toBe(200);
    expect(notices().map((m) => [m.to, m.subject])).toEqual([[SEED.emails.marta, 'Tienes 1 revisión pendiente en Servigov']]);
    await practice();
    expect(notices()).toHaveLength(1);
    t.clock.now = new Date(t.clock.now.getTime() + PENDING_NOTICE_GAP_MS);
    await practice();
    expect(notices().at(-1)!.subject).toBe('Tienes 3 revisiones pendientes en Servigov');
  });

  it('si el aviso falla (el mensajero lanza), la práctica igual se envía', async () => {
    t = await makeApp();
    const laura = await login(t, SEED.emails.laura);
    t.deps.mailer.send = async () => Promise.reject(new Error('smtp caído'));
    const s = (await t.app.inject({ method: 'POST', url: '/api/practice/start', headers: { cookie: laura }, payload: { caseId: SEED.cases.empatia } })).json();
    await t.app.inject({ method: 'POST', url: `/api/practice/${s.attempt.id}/turn`, headers: { cookie: laura }, payload: { texto: 'Entiendo, le explico. ¿Alguna duda?' } });
    const r = await t.app.inject({ method: 'POST', url: `/api/practice/${s.attempt.id}/finish`, headers: { cookie: laura } });
    expect(r.statusCode).toBe(200);
    expect(r.json().estado).toBe('en_revision');
  });
});
