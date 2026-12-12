import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { ApoyoContentResponse } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { APOYO_RESPALDO } from '../src/domain/apoyo';
import { loadApoyoContent } from '../src/services/apoyo';
import { makeApp, sessionCookie, type TestApp } from './helpers';

const dir = mkdtempSync(join(tmpdir(), 'apoyo-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('contenido del apoyo en vivo', () => {
  it('respaldo en código: cumple el contrato y trae lo mínimo', () => {
    const c = ApoyoContentResponse.parse(APOYO_RESPALDO);
    expect(c.ejercicios.map((e) => e.id)).toEqual(['respiracion', 'anclaje', 'agua_fria']);
    expect(c.ejercicios.every((e) => e.duracionSeg <= 90)).toBe(true);
    expect(c.desescalar).toHaveLength(5);
    expect(c.desescalar.every((p) => p.frases.length > 0)).toBe(true);
    const ayuda = c.pedirAyuda.join(' ');
    expect(ayuda).toMatch(/coordinador del punto/);
    expect(ayuda).toMatch(/seguridad/);
    expect(ayuda).toMatch(/Línea 123/);
    expect(c.aviso).toMatch(/no reemplaza el apoyo psicológico/i);
  });

  it('sin archivo, o con uno inválido, usa el respaldo; con uno válido, el archivo', async () => {
    expect(await loadApoyoContent(join(dir, 'no-existe.json'))).toBe(APOYO_RESPALDO);
    const roto = join(dir, 'roto.json');
    writeFileSync(roto, '{ no es json');
    expect(await loadApoyoContent(roto)).toBe(APOYO_RESPALDO);
    const incompleto = join(dir, 'incompleto.json');
    writeFileSync(incompleto, JSON.stringify({ aviso: 'x' }));
    expect(await loadApoyoContent(incompleto)).toBe(APOYO_RESPALDO);
    const bueno = join(dir, 'bueno.json');
    const propio = { ...APOYO_RESPALDO, fuente: 'Equipo de contenido, versión 1' };
    writeFileSync(bueno, JSON.stringify(propio));
    expect(await loadApoyoContent(bueno)).toEqual(propio);
  });
});

describe('GET /api/apoyo y POST /api/apoyo/uso', () => {
  let t: TestApp;
  afterEach(() => t.close());

  it('exigen sesión de cualquier rol', async () => {
    t = await makeApp();
    expect((await t.app.inject({ method: 'GET', url: '/api/apoyo' })).statusCode).toBe(401);
    expect((await t.app.inject({ method: 'POST', url: '/api/apoyo/uso', payload: { ejercicio: null, completado: false, ayudo: null } })).statusCode).toBe(401);
    for (const id of Object.values(SEED.users)) {
      const r = await t.app.inject({ method: 'GET', url: '/api/apoyo', headers: { cookie: sessionCookie(t.app, id, t.clock.now) } });
      expect(r.statusCode).toBe(200);
      ApoyoContentResponse.parse(r.json());
    }
  });

  it('registra apoyo_usado solo con los campos del contrato, sin texto y sin XP', async () => {
    t = await makeApp();
    const cookie = sessionCookie(t.app, SEED.users.laura, t.clock.now);
    const r = await t.app.inject({
      method: 'POST',
      url: '/api/apoyo/uso',
      headers: { cookie },
      payload: { ejercicio: 'respiracion', completado: true, ayudo: 3, texto: 'el ciudadano me gritó', ciudadano: 'Pedro' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true });
    expect(await t.deps.repos.eventPayloads(SEED.users.laura, 'apoyo_usado')).toEqual([{ ejercicio: 'respiracion', completado: true, ayudo: 3 }]);
    expect(await t.deps.repos.xpEntries(SEED.users.laura)).toEqual([]);
    const bad = await t.app.inject({ method: 'POST', url: '/api/apoyo/uso', headers: { cookie }, payload: { ejercicio: 'gritar', completado: true, ayudo: 3 } });
    expect(bad.json().error.code).toBe('datos_invalidos');
  });
});
