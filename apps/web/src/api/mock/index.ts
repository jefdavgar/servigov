import {
  AdminCreateUserRequest,
  ApiError,
  endpoints,
  isHumanValidated,
  LOW_CONFIDENCE_THRESHOLD,
  ReviewSubmitRequest,
  type AdminUserRow,
  type ApiClient,
  type Attempt,
  type ChatMessage,
  type CriterionAdjustment,
  type EndpointName,
  type HumanReview,
  type MyRouteResponse,
  type ReviewPriorityReason,
  type ReviewQueueItem,
  type User,
} from '@servigov/contracts';
import {
  CASES,
  createDb,
  DEMO_MENTOR_ID,
  DEMO_USER_ID,
  ENTITY,
  LESSONS,
  MOCK_LOGIN_CODE,
  msg,
  nextId,
  ROUTE,
  ROUTE_UNITS,
  UNITS,
  type MockDb,
  type MockUser,
} from './data';
import { evaluateTranscript } from './evaluate';

/*
 * Cliente simulado (por defecto en desarrollo): misma interfaz `ApiClient` que el cliente
 * http, con datos ficticios en memoria. Valida las entradas con los esquemas del contrato
 * (400 `entrada_invalida`, como la API) y cada respuesta con su esquema de salida.
 * Lo que aún no tiene pantalla rechaza con 501 `mock_pendiente`.
 */

export { MOCK_LOGIN_CODE, DEMO_USER_ID, DEMO_MENTOR_ID, ENTITY } from './data';
export { DEMO_ATTEMPTS } from './data';

let defaultDb: MockDb = createDb();

/** Vuelve a los datos sembrados (botón y atajo de desarrollo). */
export function resetMockData(): void {
  defaultDb = createDb();
}

const pendiente = (name: string) => (): Promise<never> =>
  Promise.reject(new ApiError(501, 'mock_pendiente', `Mock pendiente: ${name}`));

const notFound = (what: string) => new ApiError(404, 'no_encontrado', `No encontramos ${what}.`);

const toUser = ({ estadoAcceso: _e, ultimaActividad: _u, bienvenidaHecha: _b, ...u }: MockUser): User => u;

/** Marca «m:ss» desde el inicio del intento. */
const stamp = (from: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(from)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export interface MockOptions {
  /** Estado propio (pruebas); por defecto el compartido que reinicia `resetMockData`. */
  db?: MockDb;
  /** Demora simulada en ms (0 en pruebas). */
  latency?: number;
}

export function createMockClient(options: MockOptions = {}): ApiClient {
  const db = () => options.db ?? defaultDb;
  const latency = options.latency ?? 0;

  /** Persona de la sesión; sin sesión, la persona demo (para abrir pantallas directo en desarrollo). */
  const me = (): MockUser => {
    const d = db();
    return d.users.get(d.currentUserId ?? DEMO_USER_ID) ?? d.users.get(DEMO_USER_ID)!;
  };

  const person = (id: string) => {
    const u = db().users.get(id);
    return u ? { id: u.id, nombre: u.nombre } : { id, nombre: 'Persona' };
  };

  const caseOf = (id: string) => {
    const c = CASES.find((x) => x.id === id);
    if (!c) throw notFound('el caso');
    return c;
  };

  const attemptOf = (id: string) => {
    const a = db().attempts.get(id);
    if (!a) throw notFound('la práctica');
    return a;
  };

  const validatedCaseIds = (userId: string) =>
    new Set(
      [...db().attempts.values()]
        .filter((a) => a.userId === userId && isHumanValidated(a.estado) && a.caseId)
        .map((a) => a.caseId!),
    );

  // ---------- ruta ----------
  const DONE_SEED: Record<string, string[]> = { [DEMO_USER_ID]: ['l-1'] };

  function buildRoute(user: MockUser): MyRouteResponse {
    const validated = validatedCaseIds(user.id);
    const isDone = (l: (typeof LESSONS)[number]) =>
      l.tipo === 'practica' ? validated.has(String(l.contenido.caseId)) : (DONE_SEED[user.id] ?? []).includes(l.id);
    let current = -1;
    const unidades = UNITS.map((unidad, ui) => {
      const lessons = LESSONS.filter((l) => l.unitId === unidad.id);
      const allDone = lessons.every(isDone);
      if (!allDone && current === -1) current = ui;
      const open = current === -1 || current === ui;
      return {
        unidad,
        orden: unidad.orden,
        obligatoria: ROUTE_UNITS.find((r) => r.unitId === unidad.id)?.obligatoria ?? true,
        estado: allDone ? ('hecha' as const) : open ? ('ahora' as const) : ('bloqueada' as const),
        lecciones: lessons.map((l, li) => {
          if (isDone(l)) return { id: l.id, titulo: l.titulo, tipo: l.tipo, estado: 'hecha' as const };
          // En la unidad abierta, todo queda disponible salvo lo que va después de la segunda práctica.
          const firstPendingPractice = lessons.findIndex((x) => x.tipo === 'practica' && !isDone(x));
          const locked = !open || (firstPendingPractice !== -1 && li > firstPendingPractice);
          return { id: l.id, titulo: l.titulo, tipo: l.tipo, estado: locked ? ('bloqueada' as const) : ('ahora' as const) };
        }),
      };
    });
    const lessonsAll = unidades.flatMap((u) => u.lecciones);
    const hechas = lessonsAll.filter((l) => l.estado === 'hecha').length;
    const next = unidades.flatMap((u) => u.lecciones).find((l) => l.estado === 'ahora' && l.tipo !== 'practica') ??
      unidades.flatMap((u) => u.lecciones).find((l) => l.estado === 'ahora');
    const puedeCertificar = unidades.every((u) => !u.obligatoria || u.estado === 'hecha');
    return {
      ruta: ROUTE,
      unidades,
      avance: Math.round((100 * hechas) / Math.max(1, lessonsAll.length)),
      siguientePaso: next
        ? { tipo: next.tipo === 'practica' ? 'practica' : 'leccion', id: next.id, titulo: next.titulo }
        : puedeCertificar
          ? { tipo: 'certificado', id: ROUTE.id, titulo: 'Tu certificado' }
          : null,
      puedeCertificar,
    };
  }

  // ---------- bandeja ----------
  function priorityOf(a: Attempt): ReviewPriorityReason[] {
    const ev = db().evaluations.get(a.id)?.evaluacion;
    const out: ReviewPriorityReason[] = [];
    if (!ev) return out;
    if (ev.confianza < LOW_CONFIDENCE_THRESHOLD || ev.banderas.includes('baja_confianza')) out.push('baja_confianza');
    if (ev.banderas.includes('posible_info_incorrecta')) out.push('posible_info_incorrecta');
    const prev = [...db().reviews.values()].filter((r) => db().attempts.get(r.attemptId)?.userId === a.userId).map((r) => r.totalFinal);
    if (prev.length > 0 && Math.abs(ev.total - prev[prev.length - 1]!) >= 15) out.push('diferencia_con_previos');
    if (db().pideCertificado.has(a.id)) out.push('solicitud_certificado');
    return out;
  }

  const ORDER: ReviewPriorityReason[] = ['baja_confianza', 'posible_info_incorrecta', 'diferencia_con_previos', 'solicitud_certificado'];
  const rank = (p: ReviewPriorityReason[]) => (p.length === 0 ? ORDER.length : Math.min(...p.map((x) => ORDER.indexOf(x))));

  function queueItem(a: Attempt): ReviewQueueItem {
    const ev = db().evaluations.get(a.id)!.evaluacion;
    const c = a.caseId ? CASES.find((x) => x.id === a.caseId) : undefined;
    return {
      attemptId: a.id,
      servidor: person(a.userId),
      caso: c ? { id: c.id, titulo: c.titulo } : null,
      modo: a.modo,
      estado: a.estado,
      creadoEn: a.creadoEn,
      propuesta: ev,
      banderas: ev.banderas,
      prioridad: priorityOf(a),
      transcripcion: a.transcripcion,
    };
  }

  // ---------- servidores ----------
  function adminRow(u: MockUser): AdminUserRow {
    const route = u.rol === 'servidor' ? buildRoute(u) : null;
    return {
      ...toUser(u),
      avance: route?.avance ?? 0,
      ultimaActividad: u.ultimaActividad,
      mentora: u.mentorId ? person(u.mentorId) : null,
      estadoAcceso: u.estadoAcceso,
    };
  }

  const handlers: ApiClient = {
    health: async () => ({ ok: true, version: 'mock' }),

    authCode: async ({ email }) => {
      const venceEn = Date.now() + 10 * 60_000;
      db().codes.set(email.toLowerCase(), { codigo: MOCK_LOGIN_CODE, venceEn });
      return { enviado: true, venceEn: new Date(venceEn).toISOString() };
    },

    authVerify: async ({ email, codigo }) => {
      const d = db();
      const key = email.toLowerCase();
      const entry = d.codes.get(key);
      const user = [...d.users.values()].find((u) => u.email.toLowerCase() === key);
      if (entry && entry.venceEn < Date.now()) {
        throw new ApiError(400, 'codigo_vencido', 'El código venció. Pide uno nuevo.');
      }
      if (!entry || entry.codigo !== codigo || !user) {
        throw new ApiError(400, 'codigo_invalido', 'El código no coincide. Revísalo o pide uno nuevo.');
      }
      d.codes.delete(key);
      const primeraVez = !user.bienvenidaHecha;
      user.bienvenidaHecha = true;
      user.estadoAcceso = 'activo';
      user.ultimaActividad = new Date().toISOString();
      d.currentUserId = user.id;
      return { usuario: toUser(user), primeraVez };
    },

    adminCreateUser: async (body) => {
      const input = AdminCreateUserRequest.parse(body);
      const d = db();
      const existing = [...d.users.values()].find((u) => u.email.toLowerCase() === input.email.toLowerCase());
      if (existing) {
        if (existing.estadoAcceso === 'activo') {
          throw new ApiError(409, 'correo_existente', 'Ese correo ya tiene acceso a Servigov.');
        }
        // Correo invitado que no activó: se reenvía la invitación.
        existing.estadoAcceso = 'por_activar';
        return { usuario: toUser(existing), invitacionEnviada: true };
      }
      const user: MockUser = {
        id: nextId('u'),
        entityId: ENTITY.id,
        email: input.email,
        nombre: input.nombre,
        rol: input.rol,
        canal: input.canal,
        mentorId: input.mentorId,
        estadoAcceso: 'por_activar',
        ultimaActividad: null,
        bienvenidaHecha: false,
      };
      d.users.set(user.id, user);
      return { usuario: toUser(user), invitacionEnviada: true };
    },

    adminListUsers: async (query = {}) => {
      const q = (query.q ?? '').trim().toLowerCase();
      const usuarios = [...db().users.values()]
        .filter((u) => !query.rol || u.rol === query.rol)
        .filter((u) => !q || u.nombre.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
        .map(adminRow);
      return { usuarios };
    },

    diagnosticStart: pendiente('diagnosticStart'),
    diagnosticTurn: pendiente('diagnosticTurn'),
    diagnosticFinish: pendiente('diagnosticFinish'),

    myRoute: async () => buildRoute(me()),

    getLesson: async (id) => {
      const leccion = LESSONS.find((l) => l.id === id);
      if (!leccion) throw notFound('la lección');
      const c = leccion.tipo === 'practica' ? CASES.find((x) => x.id === leccion.contenido.caseId) : undefined;
      // Las prácticas traen un resumen del caso para el contexto (D05) antes de empezar.
      const contenido = c
        ? { ...leccion.contenido, caso: { titulo: c.titulo, situacion: c.situacion, objetivo: c.objetivo, personaSimulada: c.personaSimulada } }
        : leccion.contenido;
      return { leccion: { ...leccion, contenido } };
    },
    answerLesson: pendiente('answerLesson'),

    practiceStart: async ({ caseId, modo = 'chat' }) => {
      const c = caseOf(caseId);
      const creadoEn = new Date().toISOString();
      const first = msg('ciudadano', c.apertura, '0:00', creadoEn);
      const attempt: Attempt = {
        id: nextId('a'),
        userId: me().id,
        lessonId: null,
        caseId: c.id,
        modo,
        transcripcion: [first],
        audioUrl: null,
        estado: 'en_curso',
        creadoEn,
      };
      db().attempts.set(attempt.id, attempt);
      const { apertura: _a, guion: _g, ...caso } = c;
      return { attempt: structuredClone(attempt), caso, mensajes: [first] };
    },

    practiceTurn: async (id, { texto, modo = 'chat' }) => {
      const a = attemptOf(id);
      if (a.estado !== 'en_curso') throw new ApiError(409, 'practica_cerrada', 'Esta práctica ya terminó.');
      const c = caseOf(a.caseId ?? '');
      const turn = a.transcripcion.filter((m) => m.role === 'servidor').length;
      const now = new Date().toISOString();
      const own: ChatMessage = { ...msg('servidor', texto.trim(), stamp(a.creadoEn), now) };
      const reply = c.guion[Math.min(turn, c.guion.length - 1)]!;
      const listo = turn >= c.guion.length - 1;
      const citizen = msg('ciudadano', reply, stamp(a.creadoEn), now);
      a.transcripcion.push(own, citizen);
      void modo;
      const calm = /(entiendo|lamento|comprendo|siento|raz[oó]n|pena)/i.test(texto);
      return { mensajes: [own, citizen], emocion: Math.max(1, 4 - turn - (calm ? 1 : 0)), listo };
    },

    practiceFinish: async (id) => {
      const a = attemptOf(id);
      if (a.estado !== 'en_curso') throw new ApiError(409, 'practica_cerrada', 'Esta práctica ya terminó.');
      if (!a.transcripcion.some((m) => m.role === 'servidor')) {
        throw new ApiError(409, 'practica_vacia', 'Responde al menos una vez antes de terminar.');
      }
      const propuesta = evaluateTranscript(a.transcripcion);
      db().evaluations.set(a.id, { evaluacion: propuesta, creadoEn: new Date().toISOString() });
      a.estado = 'propuesta_ia';
      const response = { attemptId: a.id, estado: a.estado, propuesta };
      // Toda propuesta pasa a la bandeja de la mentora.
      a.estado = 'en_revision';
      return response;
    },

    voiceSession: pendiente('voiceSession'),

    listReviews: async (query = {}) => {
      const status = query.status ?? 'pending';
      const items = [...db().attempts.values()]
        .filter((a) => db().evaluations.has(a.id))
        .filter((a) => (status === 'pending' ? a.estado === 'propuesta_ia' || a.estado === 'en_revision' : isHumanValidated(a.estado)))
        .map(queueItem)
        .sort((x, y) => rank(x.prioridad) - rank(y.prioridad) || Date.parse(y.creadoEn) - Date.parse(x.creadoEn));
      return { items };
    },

    submitReview: async (attemptId, body) => {
      const parsed = ReviewSubmitRequest.safeParse(body);
      if (!parsed.success) {
        throw new ApiError(400, 'entrada_invalida', parsed.error.issues[0]?.message ?? 'Revisión inválida', parsed.error.issues);
      }
      const input = parsed.data;
      const a = attemptOf(attemptId);
      if (a.estado !== 'en_revision' && a.estado !== 'propuesta_ia') {
        throw new ApiError(409, 'ya_validado', 'Esta práctica ya fue validada.');
      }
      const ev = db().evaluations.get(a.id)!.evaluacion;
      const puntajesFinales: CriterionAdjustment[] = ev.criterios.map((c) => ({
        criterio: c.id,
        puntajeIa: c.puntaje,
        puntajeMentora: input.ajustes.find((x) => x.criterio === c.id)?.puntaje ?? c.puntaje,
      }));
      const changed = puntajesFinales.some((p) => p.puntajeIa !== p.puntajeMentora);
      const current = me();
      const revision: HumanReview = {
        attemptId: a.id,
        mentorId: current.rol === 'mentora' || current.rol === 'admin' ? current.id : DEMO_MENTOR_ID,
        decision: input.decision,
        puntajesFinales,
        totalFinal: changed ? Math.round(puntajesFinales.reduce((s, p) => s + p.puntajeMentora, 0) / puntajesFinales.length) : ev.total,
        motivo: input.decision === 'ajusta' ? (input.motivo ?? null) : null,
        comentario: input.comentario || null,
        plan: input.plan,
        revisadoEn: new Date().toISOString(),
      };
      db().reviews.set(a.id, revision);
      a.estado = 'validado';
      return { revision, attempt: structuredClone(a) };
    },

    myFeedback: async (attemptId) => {
      const a = attemptOf(attemptId);
      const revision = db().reviews.get(a.id) ?? null;
      return {
        attempt: structuredClone(a),
        propuesta: db().evaluations.get(a.id)?.evaluacion ?? null,
        revision,
        validadoPor: revision ? person(revision.mentorId) : null,
      };
    },

    issueCertificate: pendiente('issueCertificate'),
    adminGetRoute: pendiente('adminGetRoute'),
    adminUpdateRoute: pendiente('adminUpdateRoute'),
  };

  // Envoltura: valida entrada y salida con el contrato y simula la demora de red.
  const wrapped = {} as Record<string, unknown>;
  for (const name of Object.keys(handlers) as EndpointName[]) {
    const def = endpoints[name] as { body?: { safeParse: (x: unknown) => { success: boolean; error?: { issues: Array<{ message: string }> } } }; response: { parse: (x: unknown) => unknown } };
    const fn = handlers[name] as (...args: unknown[]) => Promise<unknown>;
    wrapped[name] = async (...args: unknown[]) => {
      if (latency > 0) await new Promise((r) => setTimeout(r, latency));
      const body = name === 'submitReview' ? undefined : def.body ? args[args.length - 1] : undefined;
      if (def.body && body !== undefined) {
        const check = def.body.safeParse(body);
        if (!check.success) {
          throw new ApiError(400, 'entrada_invalida', check.error?.issues[0]?.message ?? 'Entrada inválida', check.error?.issues);
        }
      }
      const out = await fn(...args);
      return def.response.parse(structuredClone(out));
    };
  }
  return wrapped as unknown as ApiClient;
}

/** Persona demo (servidor) para pantallas y pruebas. */
export const DEMO_USER: User = toUser(createDb().users.get(DEMO_USER_ID)!);
