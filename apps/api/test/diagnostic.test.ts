import { afterEach, describe, expect, it } from 'vitest';
import {
  AdminLearnerRouteResponse,
  AdminPendingRoutesResponse,
  DiagnosticFinishResponse,
  DiagnosticStartResponse,
  DiagnosticTurnResponse,
  VoiceSessionResponse,
  type VoiceSessionIssuer,
} from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { createFakeAiServices } from '../src/services/ai';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const GOOD = [
  'Buenos días, entiendo su molestia, tiene razón en estar cansada.',
  'Primero le explico el paso a paso y luego le doy el número de radicado.',
  '¿Le quedó claro o tiene alguna duda?',
];
const [U1, , , U4, U5] = SEED.units;

async function setup() {
  t = await makeApp();
  const laura = await login(t, SEED.emails.laura);
  const call = (cookie: string, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const runDiagnostic = async (turns: string[]) => {
    const start = DiagnosticStartResponse.parse((await call(laura, 'POST', '/api/diagnostic/start', { modo: 'chat' })).json());
    let listo = false;
    let casos = new Set<number>();
    for (let i = 0; i < 20 && !listo; i++) {
      const r = DiagnosticTurnResponse.parse((await call(laura, 'POST', `/api/diagnostic/${start.diagnosticoId}/turn`, { texto: turns[i % turns.length]! })).json());
      casos.add(r.casoActual);
      listo = r.listo;
    }
    expect(listo).toBe(true);
    const fin = await call(laura, 'POST', `/api/diagnostic/${start.diagnosticoId}/finish`);
    return { start, casos, fin };
  };
  return { laura, call, runDiagnostic };
}

describe('diagnóstico con Sofía y 3 casos', () => {
  it('start: Sofía y el ciudadano hablan como personas; 3 casos', async () => {
    const { laura, call } = await setup();
    const r = await call(laura, 'POST', '/api/diagnostic/start', {});
    expect(r.statusCode).toBe(201);
    const s = DiagnosticStartResponse.parse(r.json());
    expect(s.totalCasos).toBe(3);
    expect(s.casoActual).toBe(1);
    expect(s.mensajes.map((m) => [m.role, m.isAi])).toEqual([['sofia', true], ['sistema', false], ['ciudadano', true]]);
    expect(s.mensajes[0]!.texto).not.toMatch(/inteligencia artificial|\bIA\b/i);
  });

  it('finish: fortalezas y focos sin notas; ruta sugerida aplicada de inmediato y pendiente de confirmación', async () => {
    const { runDiagnostic } = await setup();
    const { casos, fin } = await runDiagnostic(GOOD);
    expect([...casos].sort()).toEqual([1, 2, 3]);
    expect(fin.statusCode).toBe(200);
    const body = DiagnosticFinishResponse.parse(fin.json());
    expect(JSON.stringify(fin.json())).not.toMatch(/"(puntaje|total|confianza)"/);
    expect(body.fortalezas).toEqual(expect.arrayContaining(['empatía', 'cierre']));
    expect(body.focos).toEqual([]);
    // Fortalezas en empatía y cierre → Jev propone saltar las opcionales 4 (cierre) y 5 (empatía); nunca una obligatoria.
    expect(body.unidadesSaltadas.sort()).toEqual([U4, U5].sort());
    expect(body.sugerencia).toMatchObject({ estado: 'pendiente', revisadaPor: null });
    expect(body.sugerencia!.sugeridas).toContain(U1);
    expect(body.ruta.unidades.filter((u) => u.estado === 'saltada').map((u) => u.unidad.id).sort()).toEqual([U4, U5].sort());
  });

  it('con focos, sugiere reforzar; no se pueden enviar turnos después de terminar', async () => {
    const { laura, call, runDiagnostic } = await setup();
    const { start, fin } = await runDiagnostic(['No sé.', 'Eso no es aquí.', 'Vuelva otro día.']);
    const body = DiagnosticFinishResponse.parse(fin.json());
    expect(body.focos).toEqual(expect.arrayContaining(['empatía', 'cierre']));
    expect(body.unidadesSaltadas).toEqual([]);
    const again = await call(laura, 'POST', `/api/diagnostic/${start.diagnosticoId}/turn`, { texto: 'hola' });
    expect(again.statusCode).toBe(409);
  });

  it('la mentora ve la ruta del servidor, la confirma o ajusta; nunca salta una obligatoria; solo su entidad', async () => {
    const { laura, call, runDiagnostic } = await setup();
    await runDiagnostic(GOOD);
    const marta = await login(t, SEED.emails.marta);
    const carlos = await login(t, SEED.emails.carlos);
    const julia = await login(t, SEED.emails.julia);
    const url = `/api/admin/servidores/${SEED.users.laura}/ruta`;

    const pend = AdminPendingRoutesResponse.parse((await call(marta, 'GET', '/api/admin/rutas/pendientes')).json());
    expect(pend.items.map((i) => i.servidor.id)).toEqual([SEED.users.laura]);

    const view = AdminLearnerRouteResponse.parse((await call(marta, 'GET', url)).json());
    expect(view.unidades).toHaveLength(5);
    expect(view.unidades.filter((u) => u.saltada).map((u) => u.unidad.id).sort()).toEqual([U4, U5].sort());
    expect(view.diagnostico?.sugerencia.estado).toBe('pendiente');
    expect(view.unidades[0]!.lecciones.length).toBeGreaterThan(0);

    const bad = await call(marta, 'PUT', url, { unidadesSaltadas: [U1] });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('unidad_obligatoria');

    const adj = AdminLearnerRouteResponse.parse((await call(marta, 'PUT', url, { unidadesSaltadas: [U5] })).json());
    expect(adj.diagnostico?.sugerencia).toMatchObject({ estado: 'ajustada', revisadaPor: { id: SEED.users.marta, nombre: 'Marta Peña' } });
    expect(adj.unidades.filter((u) => u.saltada).map((u) => u.unidad.id)).toEqual([U5]);
    expect(AdminPendingRoutesResponse.parse((await call(marta, 'GET', '/api/admin/rutas/pendientes')).json()).items).toEqual([]);

    const conf = AdminLearnerRouteResponse.parse((await call(carlos, 'PUT', url, { unidadesSaltadas: [U4, U5] })).json());
    expect(conf.diagnostico?.sugerencia.estado).toBe('confirmada');

    expect((await call(julia, 'GET', url)).statusCode).toBe(404);
    expect((await call(laura, 'GET', url)).statusCode).toBe(403);
  });
});

describe('GET /voice/session', () => {
  it('en mock entrega una credencial falsa marcada como tal', async () => {
    const { laura, call } = await setup();
    const r = await call(laura, 'GET', `/api/voice/session?proposito=practica&refId=${SEED.cases.empatia}`);
    expect(r.statusCode).toBe(200);
    const v = VoiceSessionResponse.parse(r.json());
    expect(v.simulada).toBe(true);
    expect(new Date(v.expiraEn).getTime()).toBeGreaterThan(t.clock.now.getTime());
  });

  it('nunca expone llaves: solo los campos del contrato; si el proveedor falla, 503 y se sigue por chat', async () => {
    const leaky: VoiceSessionIssuer = {
      issue: async () => ({ proveedor: 'elevenlabs', token: 'sutkn_123', expiraEn: '2026-12-12T15:15:00.000Z', vozId: null, apiKey: 'xi-secreta' }) as never,
    };
    t = await makeApp({ ai: createFakeAiServices({ voiceSession: leaky }) });
    const laura = await login(t, SEED.emails.laura);
    const r = await t.app.inject({ method: 'GET', url: '/api/voice/session?proposito=clase', headers: { cookie: laura } });
    expect(r.json()).toEqual({ proveedor: 'elevenlabs', token: 'sutkn_123', expiraEn: '2026-12-12T15:15:00.000Z', vozId: null, simulada: false });
    expect(r.body).not.toContain('xi-secreta');
    await t.close();

    t = await makeApp({ ai: createFakeAiServices({ voiceSession: { issue: () => Promise.reject(new Error('401 ElevenLabs')) } }) });
    const l2 = await login(t, SEED.emails.laura);
    const f = await t.app.inject({ method: 'GET', url: '/api/voice/session?proposito=practica', headers: { cookie: l2 } });
    expect(f.statusCode).toBe(503);
    expect(f.json().error.code).toBe('voz_no_disponible');
    expect((await t.app.inject({ method: 'GET', url: '/api/voice/session?proposito=practica' })).statusCode).toBe(401);
  });
});
