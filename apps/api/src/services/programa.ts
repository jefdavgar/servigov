import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { XP_REGLAS, type Lesson, type User, type XpMotivo } from '@servigov/contracts';
import type { Executor } from '@servigov/db';
import { fechaBogota, festivosColombia, finDiaBogota } from '../domain/calendario';
import { progresoHabilidades, unidadLograda } from '../domain/habilidades';
import { porcentajeQuiz } from '../domain/quiz';
import { recordatoriosPendientes } from '../domain/recordatorios';
import { fechasRepaso } from '../domain/repaso';
import type { RouteUnitContent } from '../domain/route';
import type { AppDeps } from '../deps';
import { emitEvent, type Log } from './eventos';
import type { MailMessage } from './mailer';

/*
 * Programa «Cuidadores de la Confianza» (E/S): XP, dominio por habilidad, repasos y recordatorios.
 * Los enganches en lecciones, práctica y revisión son best effort: nunca tumban la petición.
 */

// ---------- festivos ----------
const FESTIVOS_JSON = fileURLToPath(new URL('../../../../content/programa/festivos.json', import.meta.url));
let festivosCache: ReadonlySet<string> | null = null;

/** `content/programa/festivos.json` (arreglo de «YYYY-MM-DD», de `{ fecha }` o `{ festivos: [...] }`); si no existe, los calculados. */
export function festivos(): ReadonlySet<string> {
  if (festivosCache) return festivosCache;
  let lista: string[] | null = null;
  if (existsSync(FESTIVOS_JSON)) {
    const raw = JSON.parse(readFileSync(FESTIVOS_JSON, 'utf8')) as unknown;
    const items = Array.isArray(raw) ? raw : (raw as { festivos?: unknown } | null)?.festivos;
    if (Array.isArray(items)) {
      lista = items
        .map((x) => (typeof x === 'string' ? x : (x as { fecha?: unknown } | null)?.fecha))
        .filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x));
    }
  }
  if (!lista?.length) lista = Array.from({ length: 11 }, (_, i) => festivosColombia(2025 + i)).flat();
  festivosCache = new Set(lista);
  return festivosCache;
}

// ---------- XP ----------
/** Idempotente por `refId`: devuelve la XP ganada (0 si ya se había dado). */
export async function otorgarXp(deps: AppDeps, ex: Executor, userId: string, motivo: XpMotivo, refId: string): Promise<number> {
  const xp = XP_REGLAS[motivo];
  return (await deps.repos.addXp(ex, { userId, motivo, xp, refId, creadoEn: deps.now() })) ? xp : 0;
}

/** Motivos que cuentan para la racha: lección, práctica o repaso hechos por la persona. */
export const MOTIVOS_RACHA: readonly XpMotivo[] = ['leccion_completada', 'practica_enviada', 'repaso_completado'];

// ---------- estado del programa ----------
export interface EstadoPrograma {
  content: RouteUnitContent[];
  /** unitId → cuándo se logró. */
  logradas: Map<string, Date>;
  progreso: ReturnType<typeof progresoHabilidades>;
}

const maxDate = (ds: readonly (Date | null | undefined)[]): Date | null =>
  ds.reduce<Date | null>((a, d) => (d && (!a || d > a) ? d : a), null);

/** Unidades logradas de la ruta activa (con su fecha) y el progreso por habilidad. */
export async function estadoPrograma(deps: AppDeps, userId: string): Promise<EstadoPrograma> {
  const { repos } = deps;
  const active = await repos.activeEnrollment(userId);
  const content = active ? await repos.routeContent(active.route.id) : [];
  const umbral = active?.route.umbral ?? 100;
  const [summaries, progreso] = await Promise.all([repos.attemptSummaries([userId]), repos.lessonProgressOf(userId)]);
  const practices = (summaries.get(userId) ?? []).filter((s) => s.unitId !== null).map((s) => ({ unitId: s.unitId!, attempt: s.attempt, revision: s.revision }));
  const byLesson = new Map(progreso.map((p) => [p.lessonId, p]));
  const leccionesHechas = new Set(progreso.filter((p) => p.completadaEn).map((p) => p.lessonId));
  const quizPct = new Map<string, number>();
  for (const l of content.flatMap((u) => u.lecciones)) {
    const p = byLesson.get(l.id);
    const pct = l.tipo === 'quiz' && p ? porcentajeQuiz(l, p.respuestas) : null;
    if (pct !== null) quizPct.set(l.id, pct);
  }

  const logradas = new Map<string, Date>();
  for (const u of content) {
    if (!unidadLograda({ unitId: u.unidad.id, lecciones: u.lecciones }, { practices, umbral, leccionesHechas, quizPct })) continue;
    const conPractica = u.lecciones.some((l) => l.tipo === 'practica');
    const fecha = conPractica
      ? practices
          .filter((p) => p.unitId === u.unidad.id && p.revision && p.revision.totalFinal >= umbral)
          .map((p) => new Date(p.revision!.revisadoEn))
          .reduce<Date | null>((a, d) => (!a || d < a ? d : a), null)
      : maxDate(u.lecciones.map((l) => byLesson.get(l.id)?.completadaEn));
    logradas.set(u.unidad.id, fecha ?? deps.now());
  }

  const unidades = content.map((u) => ({ unitId: u.unidad.id, habilidad: u.unidad.habilidad ?? 'tecnica', nivel: u.unidad.nivel ?? 1, obligatoria: u.obligatoria }));
  return { content, logradas, progreso: progresoHabilidades(unidades, new Set(logradas.keys())) };
}

/** Crea los repasos de lo logrado y emite `nivel_subido` una vez por nivel alcanzado. */
export async function sincronizarPrograma(deps: AppDeps, log: Log, user: User): Promise<EstadoPrograma> {
  const estado = await estadoPrograma(deps, user.id);
  for (const [unitId, en] of estado.logradas) await deps.repos.ensureRepasos(deps.repos.db, user.id, unitId, fechasRepaso(en, festivos()));
  const ya = await deps.repos.eventPayloads(user.id, 'nivel_subido');
  for (const n of estado.progreso.nivelesAlcanzados) {
    if (ya.some((p) => p['habilidad'] === n.habilidad && p['nivel'] === n.nivel)) continue;
    await emitEvent(deps, log, { userId: user.id, entityId: user.entityId, tipo: 'nivel_subido', payload: { ...n } });
  }
  return estado;
}

async function bestEffort(log: Log, what: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    log.warn({ err }, `Programa: no se pudo ${what}`);
  }
}

// ---------- enganches en los flujos existentes ----------
/** Lección completada por primera vez: XP de lección (+ quiz perfecto) y logro de la unidad. */
export const alCompletarLeccion = (deps: AppDeps, log: Log, user: User, lesson: Lesson, respuestas: Readonly<Record<string, boolean>>) =>
  bestEffort(log, 'registrar la lección', async () => {
    await otorgarXp(deps, deps.repos.db, user.id, 'leccion_completada', lesson.id);
    if (lesson.tipo === 'quiz' && porcentajeQuiz(lesson, respuestas) === 100) await otorgarXp(deps, deps.repos.db, user.id, 'quiz_perfecto', lesson.id);
    await sincronizarPrograma(deps, log, user);
  });

export const alEnviarPractica = (deps: AppDeps, log: Log, user: User, attemptId: string) =>
  bestEffort(log, 'registrar la práctica enviada', () => otorgarXp(deps, deps.repos.db, user.id, 'practica_enviada', attemptId));

/** La mentora validó: XP de práctica validada y, si la unidad quedó lograda, repasos y nivel. */
export const alValidarPractica = (deps: AppDeps, log: Log, owner: User, attemptId: string) =>
  bestEffort(log, 'registrar la práctica validada', async () => {
    await otorgarXp(deps, deps.repos.db, owner.id, 'practica_validada', attemptId);
    await sincronizarPrograma(deps, log, owner);
  });

// ---------- recordatorios ----------
export const repasoMail = (to: string, nombre: string, n: number, appUrl: string): MailMessage => ({
  to,
  subject: n === 1 ? 'Tienes 1 repaso de 2 minutos' : `Tienes ${n} repasos cortos`,
  text: `Hola, ${nombre}.\n\n${n === 1 ? 'Te espera un repaso' : `Te esperan ${n} repasos`} de lo que ya lograste. Son preguntas cortas, sin nota.\nEntra en ${appUrl}/app cuando tengas un momento sin ciudadanos.`,
});

export const RECORDATORIO_EVENT = 'recordatorio_repaso';

/**
 * Envía los recordatorios que tocan ahora (no hay cron: lo llama `pnpm --filter @servigov/api
 * recordatorios` o un programador externo cada 15-30 min). Canal `correo` → mensajería; canal
 * `app` → solo se marca (la app los muestra en `repasosHoy`). Cada repaso se recuerda una sola vez.
 */
export async function enviarRecordatorios(deps: AppDeps, log: Log, appUrl: string): Promise<{ enviados: number; enApp: number }> {
  const ahora = deps.now();
  const candidatos = await deps.repos.reminderCandidates(finDiaBogota(fechaBogota(ahora)));
  const pendientes = recordatoriosPendientes(ahora, candidatos, festivos());
  let enviados = 0;
  let enApp = 0;
  for (const p of pendientes) {
    const c = candidatos.find((x) => x.userId === p.userId)!;
    if (p.canal === 'correo') {
      const ok = await deps.mailer.send(repasoMail(c.email, c.nombre, p.repasoIds.length, appUrl));
      if (!ok) continue;
      enviados++;
    } else enApp++;
    await deps.repos.markReminded(p.repasoIds, ahora);
    const user = await deps.repos.getUser(p.userId);
    if (user) await emitEvent(deps, log, { userId: user.id, entityId: user.entityId, tipo: RECORDATORIO_EVENT, payload: { canal: p.canal, repasoIds: p.repasoIds } });
  }
  return { enviados, enApp };
}
