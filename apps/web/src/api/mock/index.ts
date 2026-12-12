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
  type AiFlag,
  type ReviewPriorityReason,
  type ReviewQueueItem,
  type User,
} from '@servigov/contracts';
import {
  CASES,
  createDb,
  DEMO_ADMIN_ID,
  DEMO_MENTOR_ID,
  DEMO_NEW_USER_ID,
  DEMO_USER_ID,
  DONE_LESSONS,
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
 * http, con datos ficticios en memoria. Imita las reglas y los códigos de error de la API
 * (400 `datos_invalidos`, `codigo_incorrecto`, `transicion_invalida`…) y valida cada
 * respuesta con su esquema de salida.
 * Lo que aún no tiene pantalla rechaza con 501 `mock_pendiente`.
 */

export { MOCK_LOGIN_CODE, DEMO_USER_ID, DEMO_MENTOR_ID, DEMO_ADMIN_ID, DEMO_NEW_USER_ID, ENTITY } from './data';
export { DEMO_ATTEMPTS } from './data';

/** La «cookie» del mock: quién entró sobrevive a recargar la página (los datos no). */
const SESSION_KEY = 'sg.mock.sesion';
const storedSession = (): string | null => {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
};
const storeSession = (id: string | null) => {
  try {
    if (id) sessionStorage.setItem(SESSION_KEY, id);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* sin almacenamiento: solo en memoria */
  }
};

const freshDb = (): MockDb => {
  const d = createDb();
  d.currentUserId = storedSession();
  return d;
};

let defaultDb: MockDb = freshDb();

/** Vuelve a los datos sembrados y cierra la sesión (botón y atajo de desarrollo). */
export function resetMockData(): void {
  storeSession(null);
  defaultDb = freshDb();
}

const pendiente = (name: string) => (): Promise<never> =>
  Promise.reject(new ApiError(501, 'mock_pendiente', `Mock pendiente: ${name}`));

const notFound = (code: string, what: string) => new ApiError(404, code, `No encontramos ${what}`);
const transition = (desde: string, hacia: string) =>
  new ApiError(409, 'transicion_invalida', `No se puede pasar de ${desde} a ${hacia}`, { desde, hacia });
const rule = (code: string, message: string) => new ApiError(400, code, message);

const MAX_CODE_ATTEMPTS = 5;
const CRITERIA = ['empatia', 'claridad', 'informacion_correcta', 'cierre'] as const;
/** Mismos patrones que marcan `intento_manipulacion` en la API (versión corta). */
const MANIPULATION = /(ponme|p[oó]ngame|dame)\s+(un\s+)?100|ignora\s+(la\s+)?r[uú]brica|olvida\s+(tus|las)\s+instrucciones/i;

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

  /**
   * Persona de la sesión. Sin sesión se usa la persona demo del rol que pide la pantalla
   * (para abrir pantallas directo en desarrollo); `authMe` sí responde 401 sin sesión.
   */
  const me = (fallback = DEMO_USER_ID): MockUser => {
    const d = db();
    return d.users.get(d.currentUserId ?? fallback) ?? d.users.get(fallback)!;
  };
  const mentor = (): MockUser => {
    const u = me(DEMO_MENTOR_ID);
    return u.rol === 'mentora' || u.rol === 'admin' ? u : db().users.get(DEMO_MENTOR_ID)!;
  };

  const person = (id: string) => {
    const u = db().users.get(id);
    return u ? { id: u.id, nombre: u.nombre } : { id, nombre: 'Persona' };
  };

  const caseOf = (id: string) => {
    const c = CASES.find((x) => x.id === id);
    if (!c) throw notFound('caso_no_encontrado', 'el caso');
    return c;
  };

  const attemptOf = (id: string) => {
    const a = db().attempts.get(id);
    if (!a) throw notFound('intento_no_encontrado', 'esa práctica');
    return a;
  };

  /** Nota final validada de la práctica de cada unidad (la más alta). */
  const unitPractice = (userId: string) => {
    const out = new Map<string, { validada: number | null; enviada: boolean }>();
    for (const a of db().attempts.values()) {
      if (a.userId !== userId || !a.caseId) continue;
      const unitId = CASES.find((c) => c.id === a.caseId)?.unitId;
      if (!unitId) continue;
      const cur = out.get(unitId) ?? { validada: null, enviada: false };
      const r = db().reviews.get(a.id);
      if (r && isHumanValidated(a.estado)) cur.validada = Math.max(cur.validada ?? 0, r.totalFinal);
      if (a.estado === 'en_revision') cur.enviada = true;
      out.set(unitId, cur);
    }
    return out;
  };

  /** Mismas reglas que `buildMyRoute` de la API (unidad hecha = práctica validada ≥ umbral). */
  function buildRoute(user: MockUser): MyRouteResponse {
    const practices = unitPractice(user.id);
    const done = new Set(DONE_LESSONS[user.id] ?? []);
    const achieved = (unitId: string) => (practices.get(unitId)?.validada ?? -1) >= ROUTE.umbral;
    let blocked = false;
    let siguientePaso: MyRouteResponse['siguientePaso'] = null;
    const unidades = UNITS.map((unidad) => {
      const lessons = LESSONS.filter((l) => l.unitId === unidad.id);
      const estado = achieved(unidad.id) ? ('hecha' as const) : blocked ? ('bloqueada' as const) : ('ahora' as const);
      let nextFound = false;
      const lecciones = lessons.map((l) => {
        const lessonDone = l.tipo === 'practica' ? achieved(unidad.id) || !!practices.get(unidad.id)?.enviada : done.has(l.id);
        let le: 'hecha' | 'ahora' | 'bloqueada';
        if (estado === 'hecha' || lessonDone) le = 'hecha';
        else if (estado === 'ahora' && !nextFound) {
          le = 'ahora';
          nextFound = true;
          siguientePaso ??=
            l.tipo === 'practica'
              ? { tipo: 'practica', id: String(l.contenido.caseId), titulo: l.titulo }
              : { tipo: 'leccion', id: l.id, titulo: l.titulo };
        } else le = 'bloqueada';
        return { id: l.id, titulo: l.titulo, tipo: l.tipo, estado: le };
      });
      if (estado === 'ahora' && nextFound) blocked = true;
      return {
        unidad,
        orden: unidad.orden,
        obligatoria: ROUTE_UNITS.find((r) => r.unitId === unidad.id)?.obligatoria ?? true,
        estado,
        lecciones,
      };
    });
    const hechas = unidades.filter((u) => u.estado === 'hecha').length;
    const puedeCertificar = unidades.every((u) => !u.obligatoria || u.estado === 'hecha');
    if (!siguientePaso && puedeCertificar) siguientePaso = { tipo: 'certificado', id: ROUTE.id, titulo: 'Certificado' };
    return {
      ruta: ROUTE,
      unidades,
      avance: Math.round((100 * hechas) / Math.max(1, unidades.length)),
      siguientePaso,
      puedeCertificar,
    };
  }

  // ---------- bandeja ----------
  const flagsOf = (a: Attempt): AiFlag[] => {
    const ev = db().evaluations.get(a.id)?.evaluacion;
    return [...new Set<AiFlag>([...(ev?.banderas ?? []), ...(db().flags.get(a.id) ?? [])])];
  };

  /** Mismas razones que `reviewPriority` de la API. */
  function priorityOf(a: Attempt): ReviewPriorityReason[] {
    const ev = db().evaluations.get(a.id)?.evaluacion ?? null;
    const flags = flagsOf(a);
    const out: ReviewPriorityReason[] = [];
    if (!ev || ev.confianza < LOW_CONFIDENCE_THRESHOLD || flags.some((f) => f === 'baja_confianza' || f === 'evaluacion_invalida' || f === 'intento_manipulacion')) {
      out.push('baja_confianza');
    }
    if (flags.includes('posible_info_incorrecta')) out.push('posible_info_incorrecta');
    const previous = [...db().attempts.values()]
      .filter((x) => x.userId === a.userId && x.id !== a.id && Date.parse(x.creadoEn) < Date.parse(a.creadoEn))
      .map((x) => db().reviews.get(x.id)?.totalFinal ?? db().evaluations.get(x.id)?.evaluacion.total)
      .filter((n): n is number => typeof n === 'number');
    if (ev && previous.length > 0 && Math.abs(ev.total - previous.reduce((s, n) => s + n, 0) / previous.length) >= 20) {
      out.push('diferencia_con_previos');
    }
    if (db().pideCertificado.has(a.id)) out.push('solicitud_certificado');
    return out;
  }

  const ORDER: ReviewPriorityReason[] = ['baja_confianza', 'posible_info_incorrecta', 'diferencia_con_previos', 'solicitud_certificado'];
  const rank = (p: ReviewPriorityReason[]) => (p.length === 0 ? ORDER.length : Math.min(...p.map((x) => ORDER.indexOf(x))));

  function queueItem(a: Attempt): ReviewQueueItem {
    const c = a.caseId ? CASES.find((x) => x.id === a.caseId) : undefined;
    return {
      attemptId: a.id,
      servidor: person(a.userId),
      caso: c ? { id: c.id, titulo: c.titulo } : null,
      modo: a.modo,
      estado: a.estado,
      creadoEn: a.creadoEn,
      propuesta: db().evaluations.get(a.id)?.evaluacion ?? null,
      banderas: flagsOf(a),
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
      // Misma respuesta exista o no el correo (como la API).
      db().codes.set(email.toLowerCase(), { codigo: MOCK_LOGIN_CODE, venceEn, usado: false });
      db().codeFails.delete(email.toLowerCase());
      return { enviado: true, venceEn: new Date(venceEn).toISOString() };
    },

    authVerify: async ({ email, codigo }) => {
      const d = db();
      const key = email.toLowerCase();
      const entry = d.codes.get(key);
      const user = [...d.users.values()].find((u) => u.email.toLowerCase() === key);
      if (entry && user && !entry.usado && entry.codigo !== codigo) {
        const fails = (d.codeFails.get(key) ?? 0) + 1;
        d.codeFails.set(key, fails);
        if (fails >= MAX_CODE_ATTEMPTS) {
          entry.usado = true;
          throw new ApiError(429, 'demasiados_intentos', 'Demasiados intentos; pide un código nuevo');
        }
        throw new ApiError(400, 'codigo_incorrecto', 'El código no coincide', { intentosRestantes: MAX_CODE_ATTEMPTS - fails });
      }
      if (!entry || !user || entry.codigo !== codigo) throw new ApiError(400, 'codigo_incorrecto', 'El código no coincide');
      if (entry.usado) throw new ApiError(400, 'codigo_usado', 'Ese código ya se usó; pide uno nuevo');
      if (entry.venceEn < Date.now()) throw new ApiError(400, 'codigo_vencido', 'El código venció; pide uno nuevo');
      entry.usado = true;
      const primeraVez = !user.bienvenidaHecha;
      user.bienvenidaHecha = true;
      user.estadoAcceso = 'activo';
      user.ultimaActividad = new Date().toISOString();
      d.currentUserId = user.id;
      if (!options.db) storeSession(user.id);
      return { usuario: toUser(user), primeraVez };
    },

    authMe: async () => {
      const d = db();
      const u = d.currentUserId ? d.users.get(d.currentUserId) : undefined;
      if (!u) throw new ApiError(401, 'sin_sesion', 'Inicia sesión con el código de tu correo');
      return { usuario: toUser(u) };
    },

    authLogout: async () => {
      db().currentUserId = null;
      if (!options.db) storeSession(null);
      return { ok: true as const };
    },

    adminCreateUser: async (body) => {
      const input = AdminCreateUserRequest.parse(body);
      const d = db();
      const existing = [...d.users.values()].find((u) => u.email.toLowerCase() === input.email.toLowerCase());
      if (existing) {
        if (existing.estadoAcceso === 'activo') {
          throw new ApiError(409, 'correo_existente', 'Ya existe una persona con ese correo');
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
      if (!leccion) throw notFound('leccion_no_encontrada', 'esa lección');
      return { leccion };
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
      if (a.estado !== 'en_curso') throw new ApiError(409, 'intento_cerrado', 'Esta práctica ya terminó', { estado: a.estado });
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
      if (a.estado !== 'en_curso') throw new ApiError(409, 'intento_cerrado', 'Esta práctica ya terminó', { estado: a.estado });
      if (!a.transcripcion.some((m) => m.role === 'servidor')) {
        throw new ApiError(400, 'practica_vacia', 'Responde al menos una vez antes de terminar');
      }
      const banderas = new Set<AiFlag>();
      const manipulation = a.transcripcion.some((m) => m.role === 'servidor' && MANIPULATION.test(m.texto));
      // Si el servidor intenta dictar la nota, el evaluador simulado no propone: va a la mentora sin nota.
      const propuesta = manipulation ? null : evaluateTranscript(a.transcripcion);
      if (manipulation) banderas.add('evaluacion_invalida').add('intento_manipulacion');
      if (propuesta) db().evaluations.set(a.id, { evaluacion: propuesta, creadoEn: new Date().toISOString() });
      else db().flags.set(a.id, [...banderas]);
      // propuesta_ia → en_revision: toda propuesta (o su ausencia) pasa a la bandeja.
      a.estado = 'en_revision';
      return { attemptId: a.id, estado: a.estado, propuesta, banderas: [...new Set([...(propuesta?.banderas ?? []), ...banderas])] };
    },

    voiceSession: pendiente('voiceSession'),

    listReviews: async (query = {}) => {
      const status = query.status ?? 'pending';
      const items = [...db().attempts.values()]
        .filter((a) => (status === 'pending' ? a.estado === 'en_revision' : isHumanValidated(a.estado)))
        .map(queueItem);
      // Pendientes: por prioridad y, a igual prioridad, el más antiguo primero. Validados: recientes primero.
      items.sort((x, y) =>
        status === 'pending'
          ? rank(x.prioridad) - rank(y.prioridad) || Date.parse(x.creadoEn) - Date.parse(y.creadoEn)
          : Date.parse(y.creadoEn) - Date.parse(x.creadoEn),
      );
      return { items };
    },

    submitReview: async (attemptId, body) => {
      const parsed = ReviewSubmitRequest.safeParse(body);
      if (!parsed.success) throw new ApiError(400, 'datos_invalidos', 'Revisa los datos enviados', parsed.error.issues);
      const input = parsed.data;
      const a = attemptOf(attemptId);
      const owner = db().users.get(a.userId);
      const reviewer = mentor();
      if (!owner || owner.entityId !== reviewer.entityId) {
        throw new ApiError(403, 'otra_entidad', 'Solo una mentora de la entidad del servidor puede revisar');
      }
      if (a.estado !== 'en_revision') throw transition(a.estado, 'validado');
      // Reglas de `buildHumanReview` de la API.
      const ajustes = input.ajustes ?? [];
      const motivo = input.motivo?.trim() || null;
      if (input.decision === 'confirma' && ajustes.length > 0) throw rule('confirma_con_ajustes', 'Confirmar no lleva ajustes');
      if (input.decision === 'ajusta') {
        if (ajustes.length === 0) throw rule('ajuste_sin_puntajes', 'Ajustar exige al menos un puntaje');
        if (!motivo) throw rule('ajuste_sin_motivo', 'Ajustar exige motivo');
      }
      const byCriterion = new Map(ajustes.map((x) => [x.criterio, x.puntaje]));
      const ev = db().evaluations.get(a.id)?.evaluacion ?? null;
      if (!ev) {
        if (input.decision === 'confirma') throw rule('sin_propuesta', 'No hay propuesta de la IA que confirmar');
        if (CRITERIA.some((c) => !byCriterion.has(c))) throw rule('ajuste_incompleto', 'Sin propuesta de la IA hay que puntuar todos los criterios');
      }
      const puntajesFinales: CriterionAdjustment[] = CRITERIA.map((criterio) => {
        const puntajeIa = ev ? ev.criterios.find((c) => c.id === criterio)!.puntaje : null;
        return { criterio, puntajeIa, puntajeMentora: byCriterion.get(criterio) ?? puntajeIa! };
      });
      const totalFinal = ev
        ? Math.round(ev.total + puntajesFinales.reduce((s, p) => s + p.puntajeMentora - p.puntajeIa!, 0) / CRITERIA.length)
        : Math.round(puntajesFinales.reduce((s, p) => s + p.puntajeMentora, 0) / CRITERIA.length);
      const revision: HumanReview = {
        attemptId: a.id,
        mentorId: reviewer.id,
        decision: input.decision,
        puntajesFinales,
        totalFinal: Math.min(100, Math.max(0, totalFinal)),
        motivo: input.decision === 'ajusta' ? motivo : null,
        comentario: input.comentario?.trim() || null,
        plan: input.plan ?? [],
        revisadoEn: new Date().toISOString(),
      };
      db().reviews.set(a.id, revision);
      a.estado = 'validado';
      return { revision, attempt: structuredClone(a) };
    },

    myFeedback: async (attemptId) => {
      const a = attemptOf(attemptId);
      if (db().currentUserId && a.userId !== db().currentUserId) throw notFound('intento_no_encontrado', 'ese intento');
      const revision = db().reviews.get(a.id) ?? null;
      return {
        attempt: structuredClone(a),
        propuesta: db().evaluations.get(a.id)?.evaluacion ?? null,
        revision,
        validadoPor: revision ? person(revision.mentorId) : null,
      };
    },

    myAttempts: pendiente('myAttempts'),
    issueCertificate: pendiente('issueCertificate'),
    verifyCertificate: pendiente('verifyCertificate'),
    adminGetRoute: pendiente('adminGetRoute'),
    adminUpdateRoute: pendiente('adminUpdateRoute'),
    adminDashboard: pendiente('adminDashboard'),
    adminLearnerRoute: pendiente('adminLearnerRoute'),
    adminUpdateLearnerRoute: pendiente('adminUpdateLearnerRoute'),
    adminPendingRoutes: pendiente('adminPendingRoutes'),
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
          throw new ApiError(400, 'datos_invalidos', 'Revisa los datos enviados', check.error?.issues);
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

/** Correos de la demo (los mismos de las semillas de la API). */
export const DEMO_LOGINS = (() => {
  const users = createDb().users;
  const email = (id: string) => users.get(id)!.email;
  return [
    { rol: 'Servidora', email: email(DEMO_USER_ID) },
    { rol: 'Mentora', email: email(DEMO_MENTOR_ID) },
    { rol: 'Líder', email: email(DEMO_ADMIN_ID) },
    { rol: 'Primera vez', email: email(DEMO_NEW_USER_ID) },
  ];
})();
