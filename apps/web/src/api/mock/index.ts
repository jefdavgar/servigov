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
  type DiagnosticRouteSuggestion,
  type AiFlag,
  type ReviewPriorityReason,
  type ReviewQueueItem,
  type User,
} from '@servigov/contracts';
import {
  CASES,
  createDb,
  DEMO_ADMIN_ID,
  DEMO_CERT_USER_ID,
  DEMO_MENTOR_ID,
  DEMO_NEW_USER_ID,
  DEMO_USER_ID,
  DIAGNOSTIC_CASES,
  DIAGNOSTIC_GREETING,
  ENTITY,
  LESSONS,
  MOCK_LOGIN_CODE,
  msg,
  nextId,
  draftFromTramite,
  MOCK_TRAMITES,
  UNITS,
  type MockDb,
  type MockDiagnostic,
  type MockUser,
} from './data';
import { CLASS_EXAMPLE, CLASS_REPLIES, type MockQuestion } from './lessons';
import { evaluateTranscript } from './evaluate';
import { programaAgendaMock } from './programa-agenda';
import { programaGestion } from './programa-gestion';
import { programaServidorMock } from './programa-servidor';

/*
 * Cliente simulado (por defecto en desarrollo): misma interfaz `ApiClient` que el cliente
 * http, con datos ficticios en memoria. Imita las reglas y los códigos de error de la API
 * (400 `datos_invalidos`, `codigo_incorrecto`, `transicion_invalida`…) y valida cada
 * respuesta con su esquema de salida.
 * Lo que aún no tiene pantalla rechaza con 501 `mock_pendiente`.
 */

export { MOCK_LOGIN_CODE, DEMO_USER_ID, DEMO_MENTOR_ID, DEMO_ADMIN_ID, DEMO_NEW_USER_ID, DEMO_CERT_USER_ID, DEMO_CERT_CODE, ENTITY } from './data';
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

/** Estado compartido del mock (pruebas: preparar un caso sin pasar por toda la interfaz). */
export const sharedMockDb = (): MockDb => defaultDb;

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

  const caseIntro = (i: number) => `Caso ${i + 1} de ${DIAGNOSTIC_CASES.length}: ${DIAGNOSTIC_CASES[i]!.titulo}`;

  const diagnosticOf = (id: string) => {
    const d = db().diagnostics.get(id);
    if (!d || d.userId !== me().id) throw notFound('diagnostico_no_encontrado', 'ese diagnóstico');
    if (d.terminado) throw new ApiError(409, 'diagnostico_terminado', 'Este diagnóstico ya terminó');
    return d;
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
    const done = db().doneLessons.get(user.id) ?? new Set<string>();
    const skipped = db().skipped.get(user.id) ?? [];
    const { route: ruta, routeUnits } = db();
    const isOptional = (unitId: string) => routeUnits.find((r) => r.unitId === unitId)?.obligatoria === false;
    const achieved = (unitId: string) => (practices.get(unitId)?.validada ?? -1) >= ruta.umbral;
    // Orden y unidades de la ruta como las deja D14.
    const ordered = [...routeUnits]
      .sort((a, b) => a.orden - b.orden)
      .map((r) => ({ ...UNITS.find((u) => u.id === r.unitId)!, orden: r.orden }));
    let blocked = false;
    let siguientePaso: MyRouteResponse['siguientePaso'] = null;
    const unidades = ordered.map((unidad) => {
      const lessons = LESSONS.filter((l) => l.unitId === unidad.id);
      // Como `buildMyRoute` de la API: «saltada» solo para opcionales que saltó el diagnóstico.
      const estado = achieved(unidad.id)
        ? ('hecha' as const)
        : isOptional(unidad.id) && skipped.includes(unidad.id)
          ? ('saltada' as const)
          : blocked
            ? ('bloqueada' as const)
            : ('ahora' as const);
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
        obligatoria: routeUnits.find((r) => r.unitId === unidad.id)?.obligatoria ?? true,
        estado,
        lecciones,
      };
    });
    const counted = unidades.filter((u) => u.estado !== 'saltada');
    const hechas = counted.filter((u) => u.estado === 'hecha').length;
    const puedeCertificar = unidades.every((u) => !u.obligatoria || u.estado === 'hecha');
    if (!siguientePaso && puedeCertificar) siguientePaso = { tipo: 'certificado', id: ruta.id, titulo: 'Certificado' };
    return {
      ruta: { ...ruta },
      unidades,
      avance: Math.round((100 * hechas) / Math.max(1, counted.length)),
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
      // Sugerencia de Jev simulada: solo ordena y explica; nunca decide (vinculante: false).
      ...(a.estado === 'en_revision' ? { sugerencia: jevOf(a) } : {}),
    };
  }

  function jevOf(a: Attempt) {
    const prio = priorityOf(a);
    const flags = flagsOf(a) as string[];
    const ev = db().evaluations.get(a.id)?.evaluacion;
    const razones = [...new Set([...(prio as string[]), ...flags, ...(ev && ev.confianza < 0.6 ? ['baja_confianza'] : [])])];
    const prioridad = !ev ? ('persona' as const) : razones.length > 0 ? ('revision_prioritaria' as const) : ('revision_normal' as const);
    const etiqueta = { persona: 'Lo decide una persona', revision_prioritaria: 'Revisión prioritaria', revision_normal: 'Revisión normal' }[prioridad];
    return { prioridad, etiqueta, razones, vinculante: false as const };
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

  /** Persona del panel con uno de los roles (sin sesión: el líder demo). */
  const staff = (roles: Array<MockUser['rol']>): MockUser => {
    const u = me(DEMO_ADMIN_ID);
    if (!roles.includes(u.rol)) throw new ApiError(403, 'sin_permiso', 'Tu rol no tiene acceso a esta parte');
    return u;
  };
  const fold = (x: string) =>
    x
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .trim();

  const routeView = () => ({
    ruta: { ...db().route },
    unidades: [...db().routeUnits].sort((a, b) => a.orden - b.orden).map((r) => ({ ...r })),
    catalogo: UNITS,
  });

  /** Las 5 consultas del tablero, con las mismas reglas que `packages/analitica` (solo lo validado por una persona). */
  function dashboard() {
    const d = db();
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r3 = (n: number) => Math.round(n * 1000) / 1000;
    const servidores = [...d.users.values()].filter((u) => u.rol === 'servidor' && u.entityId === ENTITY.id);
    const attempts = [...d.attempts.values()].filter((a) => a.caseId && servidores.some((u) => u.id === a.userId));
    const validated = attempts.filter((a) => isHumanValidated(a.estado) && d.reviews.has(a.id));
    const inscritos = servidores.filter((u) => u.estadoAcceso === 'activo').length;
    const certificados = [...d.certificates.values()];
    const avancePorRuta = [
      {
        entityId: ENTITY.id,
        routeId: d.route.id,
        inscritos,
        leccionesCompletadas: servidores.reduce((n, u) => n + (d.doneLessons.get(u.id)?.size ?? 0), 0),
        practicasEnviadas: attempts.filter((a) => a.estado !== 'en_curso').length,
        practicasValidadas: validated.length,
        servidoresConValidacion: new Set(validated.map((a) => a.userId)).size,
        certificados: certificados.length,
        avanceCertificacion: inscritos > 0 ? r3(certificados.length / inscritos) : null,
      },
    ];
    const criteriosDebiles = CRITERIA.map((criterio) => {
      const notas = validated.map((a) => d.reviews.get(a.id)!.puntajesFinales.find((p) => p.criterio === criterio)!.puntajeMentora);
      return { criterio, revisiones: notas.length, promedioMentora: notas.length > 0 ? r1(notas.reduce((x, y) => x + y, 0) / notas.length) : null };
    }).sort((a, b) =>
      a.promedioMentora === null || b.promedioMentora === null
        ? (a.promedioMentora === null ? 1 : 0) - (b.promedioMentora === null ? 1 : 0)
        : a.promedioMentora - b.promedioMentora,
    );
    const minutos = validated.map((a) => Math.max(0, (Date.parse(d.reviews.get(a.id)!.revisadoEn) - Date.parse(a.creadoEn)) / 60_000)).sort((x, y) => x - y);
    const tiempoHastaValidacion =
      minutos.length > 0
        ? [
            {
              entityId: ENTITY.id,
              revisiones: minutos.length,
              promedioMinutos: r1(minutos.reduce((x, y) => x + y, 0) / minutos.length),
              medianaMinutos: r1(minutos[Math.floor((minutos.length - 1) / 2)]!),
              maximoMinutos: r1(minutos.at(-1)!),
            },
          ]
        : [];
    const conPropuesta = validated.filter((a) => d.evaluations.has(a.id));
    const ajustadas = conPropuesta.filter((a) => d.reviews.get(a.id)!.decision === 'ajusta').length;
    const delta = conPropuesta.reduce((n, a) => n + d.reviews.get(a.id)!.totalFinal - d.evaluations.get(a.id)!.evaluacion.total, 0);
    const tasaDeAjuste = [
      {
        entityId: ENTITY.id,
        revisiones: conPropuesta.length,
        ajustadas,
        tasaAjuste: conPropuesta.length > 0 ? r3(ajustadas / conPropuesta.length) : null,
        deltaPromedio: conPropuesta.length > 0 ? r1(delta / conPropuesta.length) : null,
        sinPropuesta: validated.length - conPropuesta.length,
      },
    ];
    const porMes = new Map<string, number>();
    for (const c of certificados) porMes.set(c.emitidoEn.slice(0, 7), (porMes.get(c.emitidoEn.slice(0, 7)) ?? 0) + 1);
    const certificadosEmitidos = [...porMes.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([mes, n]) => ({ entityId: ENTITY.id, routeId: d.route.id, mes, certificados: n }));
    return { entityId: ENTITY.id, fuente: 'memoria' as const, avancePorRuta, criteriosDebiles, tiempoHastaValidacion, tasaDeAjuste, certificadosEmitidos };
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

    diagnosticStart: async ({ modo = 'voz' }) => {
      const user = me();
      if (user.rol !== 'servidor') throw new ApiError(403, 'sin_permiso', 'Solo los servidores hacen el diagnóstico');
      const creadoEn = new Date().toISOString();
      const d: MockDiagnostic = { id: nextId('d'), userId: user.id, modo, creadoEn, caso: 0, turnos: 0, respuestas: [], terminado: false };
      db().diagnostics.set(d.id, d);
      const first = DIAGNOSTIC_CASES[0]!;
      const mensajes = [
        msg('sofia', DIAGNOSTIC_GREETING, '0:00', creadoEn),
        msg('sistema', caseIntro(0), '0:00', creadoEn),
        msg('ciudadano', first.apertura, '0:00', creadoEn),
      ];
      return { diagnosticoId: d.id, totalCasos: DIAGNOSTIC_CASES.length, casoActual: 1, mensajes };
    },

    diagnosticTurn: async (id, { texto }) => {
      const d = diagnosticOf(id);
      const total = DIAGNOSTIC_CASES.length;
      if (d.caso >= total) throw new ApiError(409, 'diagnostico_listo', 'Ya respondiste los casos; termina el diagnóstico');
      const now = new Date().toISOString();
      const c = DIAGNOSTIC_CASES[d.caso]!;
      const own = msg('servidor', texto.trim(), stamp(d.creadoEn), now);
      d.respuestas.push(texto.trim());
      d.turnos += 1;
      // Como `advanceDiagnostic`: el ciudadano cierra al agotar su guion (máximo 4 turnos).
      const cerrado = d.turnos > c.respuestas.length || d.turnos >= 4;
      const mensajes = [own, msg('ciudadano', cerrado ? c.cierre : c.respuestas[d.turnos - 1]!, stamp(d.creadoEn), now)];
      let listo = false;
      if (cerrado) {
        if (d.caso + 1 >= total) {
          d.caso = total;
          listo = true;
        } else {
          d.caso += 1;
          d.turnos = 0;
          const next = DIAGNOSTIC_CASES[d.caso]!;
          mensajes.push(msg('sistema', caseIntro(d.caso), stamp(d.creadoEn), now), msg('ciudadano', next.apertura, stamp(d.creadoEn), now));
        }
      }
      return { mensajes, casoActual: Math.min(d.caso + 1, total), listo };
    },

    diagnosticFinish: async (id) => {
      const d = diagnosticOf(id);
      if (d.respuestas.length === 0) throw new ApiError(400, 'diagnostico_vacio', 'Responde al menos un caso antes de terminar');
      d.terminado = true;
      const user = me();
      const all = d.respuestas.join(' ');
      // Perfil sin notas: palabras que muestran cada criterio (el real lo propone el evaluador).
      const SIGNS: Array<[string, RegExp]> = [
        ['empatía', /(lamento|entiendo|comprendo|siento|tiene raz[oó]n|qu[eé] pena)/i],
        ['claridad', /(primero|luego|son dos|paso|le explico|se los dejo)/i],
        ['información correcta', /(confirmo|no quiero darle|ficha|verifico|averiguo)/i],
        ['cierre', /(le qued[oó] claro|alguna duda|le escribo|le aviso|algo m[aá]s)/i],
      ];
      const fortalezas = SIGNS.filter(([, re]) => re.test(all)).map(([n]) => n);
      const focos = SIGNS.filter(([, re]) => !re.test(all)).map(([n]) => n);
      // Jev (track B) simulado: las obligatorias siempre; una opcional se propone saltar si su criterio salió fuerte.
      const NAME = { empatia: 'empatía', claridad: 'claridad', informacion_correcta: 'información correcta', cierre: 'cierre' } as const;
      const optional = db().routeUnits.filter((r) => !r.obligatoria).map((r) => UNITS.find((u) => u.id === r.unitId)!);
      const saltables = optional.filter((u) => fortalezas.includes(NAME[u.criterioPrincipal])).map((u) => u.id);
      const paraPersona = optional.filter((u) => !saltables.includes(u.id)).map((u) => u.id);
      const sugerencia: DiagnosticRouteSuggestion = {
        sugeridas: UNITS.filter((u) => !saltables.includes(u.id)).map((u) => u.id),
        saltables,
        paraPersona,
        estado: 'pendiente',
        revisadaPor: null,
        revisadaEn: null,
      };
      db().skipped.set(user.id, saltables);
      db().suggestions.set(user.id, sugerencia);
      return { ruta: buildRoute(user), fortalezas, focos, unidadesSaltadas: saltables, sugerencia };
    },

    myRoute: async () => buildRoute(me()),

    getLesson: async (id) => {
      const leccion = LESSONS.find((l) => l.id === id);
      if (!leccion) throw notFound('leccion_no_encontrada', 'esa lección');
      // Como la API: nunca salen las respuestas correctas del quiz ni de las pausas.
      const hide = (list: unknown) =>
        Array.isArray(list) ? list.map(({ correcta: _c, bien: _b, mal: _m, ...q }: Record<string, unknown>) => q) : list;
      const contenido = { ...leccion.contenido };
      if ('preguntas' in contenido) contenido.preguntas = hide(contenido.preguntas);
      if ('pausas' in contenido) contenido.pausas = hide(contenido.pausas);
      const user = me();
      return { leccion: { ...leccion, contenido }, progreso: { completada: db().doneLessons.get(user.id)?.has(id) ?? false, mensajes: [] } };
    },
    answerLesson: async (id, { preguntaId, respuesta }) => {
      const l = LESSONS.find((x) => x.id === id);
      if (!l) throw notFound('leccion_no_encontrada', 'esa lección');
      if (l.tipo === 'practica') throw rule('leccion_practica', 'La práctica se responde en la conversación');
      const user = me();
      const now = new Date().toISOString();
      const sofia = (texto: string) => msg('sofia', texto, stamp(now), now);
      const complete = () => {
        const set = db().doneLessons.get(user.id) ?? new Set<string>();
        set.add(l.id);
        db().doneLessons.set(user.id, set);
      };
      if (l.tipo === 'quiz' || l.tipo === 'video') {
        const list = (l.tipo === 'quiz' ? l.contenido.preguntas : l.contenido.pausas) as Array<MockQuestion & { pregunta?: string }> | undefined;
        const q = list?.find((x) => x.id === preguntaId);
        if (!q) throw rule('pregunta_invalida', 'Esa pregunta no es de esta lección');
        const idx = q.opciones.findIndex((o) => o === respuesta.trim());
        if (idx < 0) throw rule('opcion_invalida', 'Elige una de las opciones');
        const correcta = idx === q.correcta;
        const key = `${user.id}:${l.id}`;
        const answered = db().quizAnswers.get(key) ?? new Map<string, boolean>();
        answered.set(q.id, correcta);
        db().quizAnswers.set(key, answered);
        const completada = answered.size >= (list?.length ?? 1);
        if (completada) complete();
        const fb = q.bien && q.mal ? (correcta ? q.bien : q.mal) : correcta ? 'Exacto. Nombras la emoción y lo que perdió; luego ofreces la solución.' : 'Casi. Antes de resolver, muéstrale que entendiste lo que le pasó.';
        return { correcta, mensajes: [sofia(fb)], completada };
      }
      // Clase con Sofía: conversación libre; termina tras dos turnos.
      const key = `${user.id}:${l.id}`;
      const turn = db().classTurns.get(key) ?? 0;
      const wantsExample = /ejemplo/i.test(respuesta);
      const texto = wantsExample && turn === 0 ? CLASS_EXAMPLE : CLASS_REPLIES[Math.min(turn, CLASS_REPLIES.length - 1)]!;
      const next = wantsExample && turn === 0 ? turn : turn + 1;
      db().classTurns.set(key, next);
      const completada = next >= CLASS_REPLIES.length;
      if (completada) complete();
      return { correcta: null, mensajes: [sofia(texto)], completada };
    },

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

    // El simulador no afina la voz: se queda el texto en vivo.
    voiceTranscribe: async () => ({ texto: null }),
    voiceSession: async () => ({
      proveedor: 'elevenlabs' as const,
      token: nextId('voz-simulada'),
      expiraEn: new Date(Date.now() + 15 * 60_000).toISOString(),
      vozId: null,
      simulada: true,
    }),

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

    myAttempts: async () => {
      const user = me();
      const intentos = [...db().attempts.values()]
        .filter((a) => a.userId === user.id)
        .sort((x, y) => Date.parse(y.creadoEn) - Date.parse(x.creadoEn))
        .map((a) => {
          const c = a.caseId ? CASES.find((x) => x.id === a.caseId) : undefined;
          const r = db().reviews.get(a.id);
          // Solo lo validado por una persona: la propuesta de la IA no sale aquí.
          const validado = Boolean(r && isHumanValidated(a.estado));
          return {
            attemptId: a.id,
            caso: c ? { id: c.id, titulo: c.titulo } : null,
            modo: a.modo,
            estado: a.estado,
            creadoEn: a.creadoEn,
            validado,
            totalFinal: validado ? r!.totalFinal : null,
            validadoPor: validado ? person(r!.mentorId) : null,
            devolucion: `/api/me/feedback/${a.id}`,
          };
        });
      return { intentos };
    },

    certificateStatus: async (routeId) => {
      const user = me();
      if (routeId !== db().route.id) throw notFound('ruta_no_encontrada', 'esa ruta');
      const existing = db().certificates.get(user.id);
      // Solo consulta: no emite ni registra la solicitud (eso es `issueCertificate`).
      const route = buildRoute(user);
      const unidadesPendientes = route.unidades.filter((u) => u.obligatoria && u.estado !== 'hecha').map((u) => u.unidad.id);
      const logradas = route.unidades.some((u) => u.estado === 'hecha');
      const razon = existing ? null : !logradas ? ('sin_unidades_logradas' as const) : unidadesPendientes.length > 0 ? ('faltan_unidades_validadas' as const) : null;
      return {
        certificado: existing ? structuredClone(existing) : null,
        puedeSolicitar: !existing && razon === null,
        unidadesPendientes: existing ? [] : unidadesPendientes,
        razon,
      };
    },

    issueCertificate: async (routeId) => {
      const user = me();
      if (routeId !== db().route.id) throw notFound('ruta_no_encontrada', 'esa ruta');
      const existing = db().certificates.get(user.id);
      if (existing) return { certificado: structuredClone(existing) };
      const route = buildRoute(user);
      const pendientes = route.unidades.filter((u) => u.obligatoria && u.estado !== 'hecha').map((u) => u.unidad.id);
      const logradas = route.unidades.filter((u) => u.estado === 'hecha');
      if (pendientes.length > 0 || logradas.length === 0) {
        throw new ApiError(409, 'certificado_no_disponible', 'Aún no puedes recibir el certificado', {
          unidadesPendientes: pendientes,
          razon: logradas.length === 0 ? 'sin_unidades_logradas' : 'faltan_unidades_validadas',
        });
      }
      // Por unidad: la práctica validada más reciente y quién la validó.
      const unidades = logradas.map((u) => {
        const best = [...db().attempts.values()]
          .filter((a) => a.userId === user.id && isHumanValidated(a.estado) && CASES.find((c) => c.id === a.caseId)?.unitId === u.unidad.id)
          .map((a) => ({ a, r: db().reviews.get(a.id)! }))
          .filter((x) => x.r)
          .sort((x, y) => Date.parse(y.r.revisadoEn) - Date.parse(x.r.revisadoEn))[0]!;
        return { unitId: u.unidad.id, titulo: u.unidad.titulo, attemptId: best.a.id, validadoPor: person(best.r.mentorId), validadoEn: best.r.revisadoEn };
      });
      const block = () => Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');
      const certificado = {
        id: nextId('cert'),
        userId: user.id,
        routeId,
        emitidoEn: new Date().toISOString(),
        pdfUrl: null,
        validadoPor: unidades[0]!.validadoPor.id,
        codigo: `SG-${block()}-${block()}`,
        unidades,
      };
      db().certificates.set(user.id, certificado);
      return { certificado: structuredClone(certificado) };
    },

    verifyCertificate: async (code) => {
      const found = [...db().certificates.values()].find((c) => c.codigo?.toLowerCase() === code.trim().toLowerCase());
      if (!found?.codigo) throw notFound('certificado_no_encontrado', 'un certificado con ese código');
      const owner = db().users.get(found.userId);
      return { valido: true as const, codigo: found.codigo, nombre: owner?.nombre ?? '', ruta: db().route.nombre, entidad: ENTITY.nombre, emitidoEn: found.emitidoEn };
    },
    adminListRoutes: async () => {
      staff(['admin', 'mentora', 'contenido']);
      return { rutas: [{ ...db().route }] };
    },
    adminGetRoute: async (id) => {
      staff(['admin', 'mentora', 'contenido']);
      if (id !== db().route.id) throw notFound('ruta_no_encontrada', 'esa ruta');
      return routeView();
    },
    adminUpdateRoute: async (id, body) => {
      staff(['admin', 'contenido']);
      const d = db();
      if (id !== d.route.id) throw notFound('ruta_no_encontrada', 'esa ruta');
      if (body.unidades) {
        // Mismas reglas que la API (`route-design.ts`): exactamente las unidades de la ruta y al menos una obligatoria.
        const ids = body.unidades.map((u) => u.unitId);
        const actuales = d.routeUnits.map((u) => u.unitId);
        if (new Set(ids).size !== ids.length) throw rule('unidades_repetidas', 'Cada unidad va una sola vez');
        if (ids.some((x) => !actuales.includes(x))) throw rule('unidad_ajena', 'Esas unidades no son de la ruta');
        if (actuales.some((x) => !ids.includes(x))) throw rule('unidades_incompletas', 'Faltan unidades de la ruta');
        if (!body.unidades.some((u) => u.obligatoria)) throw rule('sin_obligatorias', 'La ruta necesita al menos una unidad obligatoria');
        d.routeUnits = [...body.unidades]
          .sort((a, b) => a.orden - b.orden)
          .map((u, i) => ({ routeId: d.route.id, unitId: u.unitId, orden: i, obligatoria: u.obligatoria }));
      }
      d.route = {
        ...d.route,
        ...(body.nombre !== undefined ? { nombre: body.nombre.trim() } : {}),
        ...(body.canal !== undefined ? { canal: body.canal } : {}),
        ...(body.diagnosticoActivo !== undefined ? { diagnosticoActivo: body.diagnosticoActivo } : {}),
        ...(body.umbral !== undefined ? { umbral: body.umbral } : {}),
      };
      return routeView();
    },
    adminDashboard: async () => {
      staff(['admin', 'mentora']);
      return dashboard();
    },
    meActivate: async ({ nombre, canal, autorizaDatos }) => {
      const user = db().users.get(me().id)!;
      if (autorizaDatos !== true) throw rule('autorizacion_requerida', 'Autoriza el tratamiento de datos para activar tu cuenta');
      user.nombre = nombre.trim();
      user.canal = canal;
      user.estadoAcceso = 'activo';
      return { usuario: toUser(user), activadaEn: new Date().toISOString() };
    },
    adminResendInvitation: async (userId) => {
      if (me().rol === 'servidor') throw new ApiError(403, 'sin_permiso', 'Solo el administrador reenvía invitaciones');
      const user = db().users.get(userId);
      if (!user) throw notFound('usuario_no_encontrado', 'esa persona');
      if (user.estadoAcceso === 'activo') throw rule('ya_activo', 'Esta persona ya entró; no necesita invitación');
      user.estadoAcceso = 'por_activar';
      return { usuario: toUser(user), invitacionEnviada: true, estadoAcceso: user.estadoAcceso };
    },
    // D13 · casos desde trámites: propone contenido o admin; aprueba solo contenido.
    adminTramites: async (query = {}) => {
      staff(['contenido', 'admin']);
      const q = fold(query.texto ?? '');
      const resultados = MOCK_TRAMITES.filter((t) => !q || fold(`${t.nombre} ${t.entidad}`).includes(q)).map((t) => ({
        id: t.id,
        nombre: t.nombre,
        entidad: t.entidad,
        ejemplo: t.ejemplo,
      }));
      return { asOf: null, resultados };
    },
    adminCases: async (query = {}) => {
      staff(['contenido', 'admin']);
      const casos = [...db().sourcedCases.values()].filter((c) => !query.estado || c.estado === query.estado);
      return { casos, unidades: UNITS };
    },
    adminCaseFromTramite: async ({ tramiteId, unitId, canal }) => {
      const who = staff(['contenido', 'admin']);
      if (!UNITS.some((u) => u.id === unitId)) throw rule('unidad_invalida', 'Esa unidad no existe');
      const t = MOCK_TRAMITES.find((x) => x.id === tramiteId);
      if (!t) throw notFound('tramite_no_encontrado', 'ese trámite');
      const draft = draftFromTramite(t, unitId, canal ?? 'presencial', person(who.id));
      if (db().sourcedCases.has(draft.caso.id)) {
        throw new ApiError(409, 'caso_existente', 'Ya hay un caso de ese trámite', { caseId: draft.caso.id });
      }
      db().sourcedCases.set(draft.caso.id, draft);
      return { caso: structuredClone(draft) };
    },
    adminApproveCase: async (id) => {
      // La persona que valida: solo rol contenido.
      const who = staff(['contenido']);
      const c = db().sourcedCases.get(id);
      if (!c) throw notFound('caso_no_encontrado', 'ese borrador');
      if (c.estado !== 'borrador') throw new ApiError(409, 'caso_ya_aprobado', 'Ese caso ya estaba aprobado');
      c.estado = 'aprobado';
      c.aprobadoPor = person(who.id);
      c.aprobadoEn = new Date().toISOString();
      return { caso: structuredClone(c) };
    },
    adminLearnerRoute: pendiente('adminLearnerRoute'),
    adminUpdateLearnerRoute: pendiente('adminUpdateLearnerRoute'),
    adminPendingRoutes: pendiente('adminPendingRoutes'),
    // Programa «Cuidadores de la Confianza»: el frente web los simula.
    myProgress: pendiente('myProgress'),
    updateReminder: pendiente('updateReminder'),
    answerRepaso: pendiente('answerRepaso'),
    startSession: pendiente('startSession'),
    rateSession: pendiente('rateSession'),
    apoyoContent: pendiente('apoyoContent'),
    apoyoUso: pendiente('apoyoUso'),
    createReport: pendiente('createReport'),
    myReports: pendiente('myReports'),
    contentReports: pendiente('contentReports'),
    updateReport: pendiente('updateReport'),
    reportToCase: pendiente('reportToCase'),
    proposeActivity: pendiente('proposeActivity'),
    entityActivities: pendiente('entityActivities'),
    updateActivity: pendiente('updateActivity'),
    submitActivity: pendiente('submitActivity'),
    pendingActivities: pendiente('pendingActivities'),
    reviewActivity: pendiente('reviewActivity'),
    myActivities: pendiente('myActivities'),
    attendActivity: pendiente('attendActivity'),
    puntos: pendiente('puntos'),
    ...programaServidorMock({ db, me }),
    programDashboard: pendiente('programDashboard'),
    programMetrics: pendiente('programMetrics'),
    ...programaGestion({ db, me, person }),
    ...programaAgendaMock({ db, me }),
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
    { rol: 'Contenido', email: email('u-diana') },
    { rol: 'Primera vez', email: email(DEMO_NEW_USER_ID) },
    { rol: 'Con certificado', email: email(DEMO_CERT_USER_ID) },
  ];
})();
