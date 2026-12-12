import { afterEach, describe, expect, it } from 'vitest';
import { FeedbackResponse, MyRouteResponse, ReviewsResponse, ReviewSubmitResponse, type Evaluator } from '@servigov/contracts';
import { SEED } from '@servigov/db';
import { createFakeAiServices, createFakeEvaluator } from '../src/services/ai';
import { login, makeApp, type TestApp } from './helpers';

let t: TestApp;
afterEach(async () => {
  await t?.close();
  t = undefined as unknown as TestApp;
});

const GOOD = [
  'Buenos días, entiendo su molestia, tres veces es mucho.',
  'Primero le muestro el paso a paso para descargar el recibo en línea.',
  '¿Le quedó claro o tiene alguna duda?',
];

async function setup(evaluator?: Evaluator) {
  t = await makeApp(evaluator ? { ai: createFakeAiServices({ evaluator }) } : {});
  const laura = await login(t, SEED.emails.laura);
  const marta = await login(t, SEED.emails.marta);
  const call = (cookie: string, method: 'GET' | 'POST', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });
  const finished = async (turns = GOOD, caseId: string = SEED.cases.empatia) => {
    const s = (await call(laura, 'POST', '/api/practice/start', { caseId })).json();
    for (const texto of turns) await call(laura, 'POST', `/api/practice/${s.attempt.id}/turn`, { texto });
    expect((await call(laura, 'POST', `/api/practice/${s.attempt.id}/finish`)).statusCode).toBe(200);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    return s.attempt.id as string;
  };
  const queue = async (cookie = marta, status = 'pending') =>
    ReviewsResponse.parse((await call(cookie, 'GET', `/api/reviews?status=${status}`)).json()).items;
  return { laura, marta, call, finished, queue };
}

describe('bandeja y revisión humana', () => {
  it('confirma: la nota solo se vuelve definitiva tras la mentora; la devolución dice quién validó', async () => {
    const { laura, marta, call, finished, queue } = await setup();
    const id = await finished();

    const before = FeedbackResponse.parse((await call(laura, 'GET', `/api/me/feedback/${id}`)).json());
    expect(before.propuesta).not.toBeNull();
    expect(before.revision).toBeNull();
    expect(before.validadoPor).toBeNull();
    expect(before.attempt.estado).toBe('en_revision');

    const items = await queue();
    expect(items.map((i) => i.attemptId)).toEqual([id]);
    expect(items[0]!.servidor.nombre).toBe('Laura Gómez');

    const r = await call(marta, 'POST', `/api/reviews/${id}`, { decision: 'confirma', comentario: 'Bien el cierre' });
    expect(r.statusCode).toBe(200);
    const body = ReviewSubmitResponse.parse(r.json());
    expect(body.attempt.estado).toBe('validado');
    expect(body.revision.totalFinal).toBe(before.propuesta!.total);

    const after = FeedbackResponse.parse((await call(laura, 'GET', `/api/me/feedback/${id}`)).json());
    expect(after.validadoPor).toEqual({ id: SEED.users.marta, nombre: 'Marta Peña' });
    expect(after.revision?.decision).toBe('confirma');
    expect(await queue()).toHaveLength(0);
    expect((await queue(marta, 'done')).map((i) => i.attemptId)).toEqual([id]);

    // La unidad queda hecha y suma avance (umbral 70).
    const ruta = MyRouteResponse.parse((await call(laura, 'GET', '/api/me/route')).json());
    expect(ruta.unidades[0]!.estado).toBe('hecha');
    expect(ruta.avance).toBe(20);

    // Transición ilegal: no se revisa dos veces.
    const again = await call(marta, 'POST', `/api/reviews/${id}`, { decision: 'confirma' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('transicion_invalida');
  });

  it('ajusta: exige puntajes y motivo; guarda nota IA y nota mentora; la devolución muestra por qué cambió', async () => {
    const { laura, marta, call, finished } = await setup();
    const id = await finished();
    const noReason = await call(marta, 'POST', `/api/reviews/${id}`, { decision: 'ajusta', ajustes: [{ criterio: 'cierre', puntaje: 40 }] });
    expect(noReason.statusCode).toBe(400);
    expect(noReason.json().error.code).toBe('datos_invalidos');
    const noScores = await call(marta, 'POST', `/api/reviews/${id}`, { decision: 'ajusta', motivo: 'x' });
    expect(noScores.statusCode).toBe(400);

    const ok = await call(marta, 'POST', `/api/reviews/${id}`, {
      decision: 'ajusta',
      ajustes: [{ criterio: 'cierre', puntaje: 40 }],
      motivo: 'No confirmó que la persona entendiera',
      plan: [{ texto: 'Repasar la lección de cierre' }],
    });
    expect(ok.statusCode).toBe(200);
    const fb = FeedbackResponse.parse((await call(laura, 'GET', `/api/me/feedback/${id}`)).json());
    expect(fb.revision?.motivo).toBe('No confirmó que la persona entendiera');
    const cierre = fb.revision?.puntajesFinales.find((p) => p.criterio === 'cierre');
    expect(cierre).toEqual({ criterio: 'cierre', puntajeIa: fb.propuesta!.criterios.find((c) => c.id === 'cierre')!.puntaje, puntajeMentora: 40 });
    expect(fb.revision!.totalFinal).toBeLessThan(fb.propuesta!.total);
  });

  it('mentora de otra entidad: no ve la bandeja ajena y no puede revisar; servidor y admin tampoco', async () => {
    const { laura, call, finished, queue } = await setup();
    const id = await finished();
    const julia = await login(t, SEED.emails.julia);
    expect(await queue(julia)).toHaveLength(0);
    const r = await call(julia, 'POST', `/api/reviews/${id}`, { decision: 'confirma' });
    expect(r.statusCode).toBe(403);
    expect(r.json().error.code).toBe('otra_entidad');
    expect((await call(laura, 'POST', `/api/reviews/${id}`, { decision: 'confirma' })).statusCode).toBe(403);
    const carlos = await login(t, SEED.emails.carlos);
    expect((await call(carlos, 'GET', '/api/reviews?status=pending')).statusCode).toBe(403);
    // Otra persona no ve la devolución.
    const andres = await login(t, SEED.emails.andres);
    expect((await call(andres, 'GET', `/api/me/feedback/${id}`)).statusCode).toBe(404);
  });

  it('no se revisa un intento en curso', async () => {
    const { laura, marta, call } = await setup();
    const s = (await call(laura, 'POST', '/api/practice/start', { caseId: SEED.cases.empatia })).json();
    const r = await call(marta, 'POST', `/api/reviews/${s.attempt.id}`, { decision: 'confirma' });
    expect(r.statusCode).toBe(409);
  });

  it('orden de la bandeja: sin propuesta y baja confianza primero, luego info incorrecta, luego el resto', async () => {
    const { finished, queue, marta, call } = await setup();
    const calm = await finished();
    const low = await finished(['Hola.']);
    t.deps.ai.evaluator = {
      evaluate: async (i) => {
        const r = await createFakeEvaluator().evaluate(i);
        if (r.estado !== 'valida') return r;
        return { ...r, evaluacion: { ...r.evaluacion, banderas: ['posible_info_incorrecta'] } };
      },
    };
    const info = await finished();
    t.deps.ai.evaluator = {
      evaluate: async (i) => ({ estado: 'invalida', evaluacion: null, banderas: ['evaluacion_invalida'], motivos: ['x'], intentos: 2, modelo: 'm', versionRubrica: i.versionRubrica }),
    };
    const invalid = await finished();

    const items = await queue();
    expect(items.map((i) => i.attemptId)).toEqual([low, invalid, info, calm]);
    expect(items[1]).toMatchObject({ propuesta: null, prioridad: ['baja_confianza'] });
    expect(items[1]!.banderas).toContain('evaluacion_invalida');
    expect(items[2]!.prioridad).toEqual(['posible_info_incorrecta']);

    // Sin propuesta: no se confirma; la mentora puntúa todo.
    expect((await call(marta, 'POST', `/api/reviews/${invalid}`, { decision: 'confirma' })).json().error.code).toBe('sin_propuesta');
    const partial = await call(marta, 'POST', `/api/reviews/${invalid}`, { decision: 'ajusta', ajustes: [{ criterio: 'cierre', puntaje: 80 }], motivo: 'La IA no evaluó' });
    expect(partial.json().error.code).toBe('ajuste_incompleto');
    const full = await call(marta, 'POST', `/api/reviews/${invalid}`, {
      decision: 'ajusta',
      ajustes: (['empatia', 'claridad', 'informacion_correcta', 'cierre'] as const).map((criterio) => ({ criterio, puntaje: 80 })),
      motivo: 'La IA no evaluó; puntúo desde la transcripción',
    });
    expect(full.statusCode).toBe(200);
    expect(ReviewSubmitResponse.parse(full.json()).revision.puntajesFinales[0]!.puntajeIa).toBeNull();
  });
});
