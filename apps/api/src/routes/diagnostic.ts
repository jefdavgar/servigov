import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  DiagnosticStartRequest,
  DiagnosticTurnRequest,
  endpoints,
  type Case,
  type ChatMessage,
  type ChatRole,
  type DiagnosticFinishResponse,
  type DiagnosticStartResponse,
  type DiagnosticTurnResponse,
  type Lesson,
  type User,
} from '@servigov/contracts';
import { CASOS, toCase } from '@servigov/ai';
import type { DiagnosticRow } from '@servigov/db';
import { chatMessage } from '../domain/chat';
import { advanceDiagnostic, appliedSkips, diagnosticProfile } from '../domain/diagnostic';
import { validateEvaluation } from '../domain/evaluation';
import type { AppDeps } from '../deps';
import { HttpError, parseInput } from '../http';
import { currentUser, requireRole } from '../plugins/session';
import { emitEvent } from '../services/eventos';
import { conVoz } from '../services/voz-respuesta';
import { suggestionOut } from './learner-route';
import { loadMyRoute } from './me';

/** Casos del diagnóstico de `content/casos` (tipo diagnóstico), en orden de id. */
export const DIAGNOSTIC_CASES: readonly Case[] = CASOS.filter((c) => c.tipo === 'diagnostico')
  .toSorted((a, b) => a.id.localeCompare(b.id))
  .map(toCase);

/** «Lección» que Sofía usa para dar la bienvenida al diagnóstico. */
const DIAGNOSTIC_LESSON: Lesson = {
  id: 'diagnostico',
  unitId: 'unidad-diagnostico',
  tipo: 'clase',
  titulo: 'Diagnóstico inicial',
  contenido: { guion: ['Tres conversaciones cortas con ciudadanos simulados para conocer tu punto de partida. No es una nota.'] },
};

const caseIntro = (i: number, total: number, caso: Case) => `Caso ${i + 1} de ${total}: ${caso.titulo}`;

export async function diagnosticRoutes(app: FastifyInstance, deps: AppDeps) {
  const { repos, ai } = deps;
  const msg = (start: string, role: ChatRole, texto: string): ChatMessage =>
    chatMessage({ id: randomUUID(), start, now: deps.now(), role, texto });
  const caseById = (id: string) => DIAGNOSTIC_CASES.find((c) => c.id === id) ?? null;

  async function ownDiagnostic(user: User, id: string): Promise<DiagnosticRow> {
    const d = await repos.getDiagnostic(id).catch(() => null);
    if (!d || d.userId !== user.id) throw new HttpError(404, 'diagnostico_no_encontrado', 'No encontramos ese diagnóstico');
    if (d.estado !== 'en_curso') throw new HttpError(409, 'diagnostico_terminado', 'Este diagnóstico ya terminó');
    return d;
  }

  app.post(endpoints.diagnosticStart.path, { preHandler: requireRole('servidor') }, async (req, reply): Promise<DiagnosticStartResponse> => {
    const user = currentUser(req);
    const { modo } = parseInput(DiagnosticStartRequest, req.body);
    const active = await repos.activeEnrollment(user.id);
    if (!active) throw new HttpError(404, 'sin_ruta', 'Aún no tienes una ruta asignada');
    if (!active.route.diagnosticoActivo) throw new HttpError(409, 'diagnostico_inactivo', 'Tu ruta no tiene diagnóstico');
    if (DIAGNOSTIC_CASES.length === 0) throw new HttpError(503, 'sin_casos', 'No hay casos de diagnóstico cargados');

    const start = deps.now().toISOString();
    const first = DIAGNOSTIC_CASES[0]!;
    const [hello, opened] = await Promise.all([
      ai.tutor.greet({ learner: { nombre: user.nombre, canal: user.canal }, leccion: DIAGNOSTIC_LESSON }),
      ai.citizen.open(first),
    ]);
    const mensajes = [
      msg(start, 'sofia', hello.mensaje.texto),
      msg(start, 'sistema', caseIntro(0, DIAGNOSTIC_CASES.length, first)),
      msg(start, 'ciudadano', opened.mensaje.texto),
    ];
    const d = await repos.createDiagnostic({
      userId: user.id,
      routeId: active.route.id,
      modo,
      casos: DIAGNOSTIC_CASES.map((c) => c.id),
      transcripciones: [mensajes],
      creadoEn: new Date(start),
    });
    await emitEvent(deps, req.log, { userId: user.id, entityId: user.entityId, tipo: 'diagnostico_iniciado', payload: { diagnosticoId: d.id, routeId: active.route.id, modo } });
    reply.code(201);
    // Por voz, Sofía saluda y el primer ciudadano abre hablando, cada uno con su voz.
    return { diagnosticoId: d.id, totalCasos: d.casos.length, casoActual: 1, mensajes: await conVoz(deps, req.log, { userId: user.id, modo, mensajes, caso: first }) };
  });

  app.post(endpoints.diagnosticTurn.path, { preHandler: requireRole('servidor') }, async (req): Promise<DiagnosticTurnResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const { texto, modo } = parseInput(DiagnosticTurnRequest, req.body);
    const d = await ownDiagnostic(user, id);
    const total = d.casos.length;
    if (d.casoActual >= total) throw new HttpError(409, 'diagnostico_listo', 'Ya respondiste los casos; termina el diagnóstico');
    const caso = caseById(d.casos[d.casoActual]!);
    if (!caso) throw new HttpError(503, 'sin_casos', 'El caso del diagnóstico ya no existe');

    const start = d.creadoEn.toISOString();
    const transcripciones = d.transcripciones.map((t) => [...t]);
    const current = transcripciones[d.casoActual] ?? [];
    // Lo que escribe el servidor es dato: se guarda tal cual y nunca se interpreta.
    const own = msg(start, 'servidor', texto);
    current.push(own);
    const r = await ai.citizen.reply({ caso, historial: current });
    const answer = msg(start, 'ciudadano', r.mensaje.texto);
    current.push(answer);
    transcripciones[d.casoActual] = current;

    const step = advanceDiagnostic({ caso: d.casoActual, total, terminado: r.terminado, turnosServidor: current.filter((m) => m.role === 'servidor').length });
    let casoActual = d.casoActual;
    let intro: ChatMessage[] = [];
    let next: Case | null = null;
    if (step.cambioDeCaso) {
      next = caseById(d.casos[step.caso]!);
      if (next) {
        const opened = await ai.citizen.open(next);
        intro = [msg(start, 'sistema', caseIntro(step.caso, total, next)), msg(start, 'ciudadano', opened.mensaje.texto)];
        transcripciones[step.caso] = intro;
      }
      casoActual = step.caso;
    } else if (step.listo) casoActual = total; // todos los casos respondidos
    const saved = await repos.saveDiagnosticTurn(id, casoActual, transcripciones);
    if (!saved) throw new HttpError(409, 'diagnostico_terminado', 'Este diagnóstico ya terminó');
    // Por voz, cada ciudadano responde con su propia voz (el audio no se guarda).
    const [deEste, delSiguiente] = await Promise.all([
      conVoz(deps, req.log, { userId: user.id, modo, mensajes: [own, answer], caso }),
      conVoz(deps, req.log, { userId: user.id, modo, mensajes: intro, caso: next }),
    ]);
    return { mensajes: [...deEste, ...delSiguiente], casoActual: Math.min(casoActual + 1, total), listo: step.listo };
  });

  app.post(endpoints.diagnosticFinish.path, { preHandler: requireRole('servidor') }, async (req): Promise<DiagnosticFinishResponse> => {
    const user = currentUser(req);
    const { id } = req.params as { id: string };
    const d = await ownDiagnostic(user, id);
    const all = d.transcripciones.flat();
    if (!all.some((m) => m.role === 'servidor')) throw new HttpError(400, 'diagnostico_vacio', 'Responde al menos un caso antes de terminar');

    // Puntajes internos por caso (nunca salen): solo para fortalezas y focos.
    const perCase = await Promise.all(
      d.transcripciones.map(async (t, i) => {
        const caso = caseById(d.casos[i] ?? '');
        if (!caso || !t.some((m) => m.role === 'servidor')) return null;
        try {
          const out = await ai.evaluator.evaluate({ caso, transcripcion: t, versionRubrica: ai.versionRubrica });
          if (out.estado !== 'valida') return null;
          const check = validateEvaluation(out.evaluacion, t);
          return check.ok ? check.evaluacion.criterios.map((c) => ({ criterio: c.id, puntaje: c.puntaje })) : null;
        } catch (err) {
          req.log.warn({ err }, 'El evaluador no respondió en el diagnóstico; el caso no cuenta');
          return null;
        }
      }),
    );
    const { fortalezas, focos } = diagnosticProfile(perCase.filter((x) => x !== null));

    const content = await repos.routeContent(d.routeId);
    const unidades = content.map((u) => ({ unitId: u.unidad.id, titulo: u.unidad.titulo, criterioPrincipal: u.unidad.criterioPrincipal, obligatoria: u.obligatoria }));
    let sugerencia: { sugeridas: string[]; saltables: string[]; paraPersona: string[] };
    try {
      const s = await deps.decisiones.rutaSugerida({ unidades, transcripcion: all, fortalezas, focos });
      sugerencia = { sugeridas: s.sugeridas, saltables: s.saltables, paraPersona: s.paraPersona };
    } catch (err) {
      // Sin Jev no se salta nada: las obligatorias quedan, lo opcional lo decide una persona.
      req.log.warn({ err }, 'Jev no sugirió la ruta; decide una persona');
      sugerencia = {
        sugeridas: unidades.filter((u) => u.obligatoria).map((u) => u.unitId),
        saltables: [],
        paraPersona: unidades.filter((u) => !u.obligatoria).map((u) => u.unitId),
      };
    }
    // Specs §3 regla 4: la ruta se aplica de inmediato; queda pendiente de confirmación humana.
    const unidadesSaltadas = appliedSkips(unidades, sugerencia.saltables);
    const done = await repos.finishDiagnostic(id, { fortalezas, focos, sugerencia, terminadoEn: deps.now() });
    if (!done) throw new HttpError(409, 'diagnostico_terminado', 'Este diagnóstico ya terminó');
    await repos.setSkippedUnits(user.id, d.routeId, unidadesSaltadas);
    await emitEvent(deps, req.log, {
      userId: user.id,
      entityId: user.entityId,
      tipo: 'diagnostico_terminado',
      payload: { diagnosticoId: id, routeId: d.routeId, unidadesSaltadas, paraPersona: sugerencia.paraPersona },
    });
    const ruta = await loadMyRoute(deps, user.id);
    if (!ruta) throw new HttpError(404, 'sin_ruta', 'Aún no tienes una ruta asignada');
    return { ruta, fortalezas, focos, unidadesSaltadas, sugerencia: await suggestionOut(deps, done) };
  });
}
