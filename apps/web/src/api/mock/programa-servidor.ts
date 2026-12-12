import {
  ApiError,
  VIGENCIA_CERTIFICADO_MESES,
  XP_NIVELES,
  XP_REGLAS,
  BADGE_NOMBRE,
  type Activity,
  type ApiClient,
  type ApoyoUsoRequest,
  type GeneralLevel,
  type MyProgressResponse,
  type PuntoAtencion,
  type ReminderPrefs,
  type Repaso,
  type Report,
  type ReportCategory,
  type SessionKind,
  type Device,
  type Skill,
  type SkillProgress,
  type Streak,
  type XpMotivo,
} from '@servigov/contracts';
import { APOYO_RESPALDO } from '../../lib/apoyoContenido';
import { ago, DEMO_CERT_USER_ID, DEMO_USER_ID, ENTITY, nextId, UNITS, type MockDb, type MockUser } from './data';

/*
 * Programa «Cuidadores de la Confianza», lado del servidor público (frente web): progreso,
 * repasos, recordatorio, sesiones, apoyo en vivo, «me pasó esto», actividades de la entidad y
 * puntos de la red CADE. Los endpoints de gestión (bandeja de contenido, actividades del
 * enlace, tablero) los simula otro archivo; el estado vive aquí (`programaEstado`) para que
 * ambos lados vean los mismos reportes y actividades.
 * Reglas que imita: el apoyo en vivo no da XP ni guarda qué pasó; reporte da XP una vez al día;
 * racha en días hábiles lunes a sábado (domingos y festivos no la rompen).
 */

// ---------- habilidad y nivel de las unidades de ejemplo ----------
/** Las unidades sembradas no traen habilidad (campo aditivo): se la damos aquí, solo en el mock. */
const UNIT_SKILL: Record<string, { habilidad: Skill; nivel: number }> = {
  'un-1': { habilidad: 'socioemocional', nivel: 1 },
  'un-2': { habilidad: 'socioemocional', nivel: 1 },
  'un-3': { habilidad: 'tecnica', nivel: 1 },
  'un-4': { habilidad: 'tecnica', nivel: 1 },
  'un-5': { habilidad: 'estrategica', nivel: 1 },
};
for (const u of UNITS) Object.assign(u, UNIT_SKILL[u.id]);

// ---------- días hábiles ----------
/** Festivos de Colombia cercanos a la demo (no rompen la racha). */
const FESTIVOS = new Set(['2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25', '2027-01-01', '2027-01-11', '2027-03-22']);
const DAY = 86_400_000;
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isHabil = (d: Date) => d.getDay() !== 0 && !FESTIVOS.has(dayKey(d));
const prevHabil = (d: Date) => {
  const x = new Date(d);
  do x.setDate(x.getDate() - 1);
  while (!isHabil(x));
  return x;
};
/** Los `n` días hábiles anteriores a hoy (sin hoy), del más reciente al más antiguo. */
const habilesAntes = (n: number, from = new Date()) => {
  const out: Date[] = [];
  let d = new Date(from);
  for (let i = 0; i < n; i++) {
    d = prevHabil(d);
    out.push(d);
  }
  return out;
};

// ---------- estado ----------
interface UserProgress {
  /** XP ganada antes del registro detallado (historia de la demo). */
  xpBase: number;
  log: Array<{ motivo: XpMotivo; xp: number; en: string }>;
  /** Días con lección, práctica o repaso («YYYY-MM-DD» local). */
  dias: Set<string>;
  mejor: number;
  habilidades: SkillProgress[];
  repasos: Repaso[];
  recordatorio: ReminderPrefs;
  /** Día del último reporte que dio XP (máx. 1 al día). */
  reporteXpDia: string | null;
}

interface MockSession {
  userId: string;
  tipo: SessionKind;
  dispositivo: Device;
  refId: string | null;
  inicio: string;
  puntaje: number | null;
}

export interface ProgramaEstado {
  progreso: Map<string, UserProgress>;
  /** Respuesta correcta de cada pregunta de repaso (solo el mock la conoce). */
  correctas: Map<string, number>;
  sesiones: Map<string, MockSession>;
  /** Solo uso: nunca qué pasó ni quién era el ciudadano. */
  apoyoUsos: Array<ApoyoUsoRequest & { userId: string; en: string }>;
  reportes: Map<string, Report>;
  /** Dueño de cada reporte (aunque no muestre su nombre). */
  reporteDe: Map<string, string>;
  actividades: Map<string, Activity>;
  /** Quién marcó asistencia a cada actividad. */
  asistencia: Map<string, Set<string>>;
  puntos: PuntoAtencion[];
}

export const PUNTOS: PuntoAtencion[] = [
  { id: 'p-cad', nombre: 'SuperCADE CAD', tipo: 'supercade', localidad: 'Teusaquillo' },
  { id: 'p-americas', nombre: 'SuperCADE Américas', tipo: 'supercade', localidad: 'Kennedy' },
  { id: 'p-bosa', nombre: 'SuperCADE Bosa', tipo: 'supercade', localidad: 'Bosa' },
  { id: 'p-suba', nombre: 'SuperCADE Suba', tipo: 'supercade', localidad: 'Suba' },
  { id: 'p-20julio', nombre: 'SuperCADE 20 de Julio', tipo: 'supercade', localidad: 'San Cristóbal' },
  { id: 'p-engativa', nombre: 'SuperCADE Engativá', tipo: 'supercade', localidad: 'Engativá' },
  { id: 'p-manitas', nombre: 'SuperCADE Manitas', tipo: 'supercade', localidad: 'Ciudad Bolívar' },
  { id: 'p-fontibon', nombre: 'CADE Fontibón', tipo: 'cade', localidad: 'Fontibón' },
];

const ENLACE = { id: 'u-sandra', nombre: 'Sandra Ruiz' };
const CONTENIDO = { id: 'u-diana', nombre: 'Diana Torres' };

const REMINDER_DEFAULT: ReminderPrefs = { activo: true, hora: '07:30', canal: 'app', dias: [1, 2, 3, 4, 5, 6] };

const SKILLS_BASE: SkillProgress[] = [
  { habilidad: 'tecnica', nivel: 1, dominio: 0, unidadesNivel: 5, unidadesLogradas: 0, completa: false },
  { habilidad: 'socioemocional', nivel: 1, dominio: 0, unidadesNivel: 4, unidadesLogradas: 0, completa: false },
  { habilidad: 'estrategica', nivel: 1, dominio: 0, unidadesNivel: 3, unidadesLogradas: 0, completa: false },
];
const skill = (habilidad: Skill, nivel: number, unidadesNivel: number, unidadesLogradas: number, completa = false): SkillProgress => ({
  habilidad,
  nivel,
  dominio: Math.round((100 * unidadesLogradas) / unidadesNivel),
  unidadesNivel,
  unidadesLogradas,
  completa,
});

/** Un repaso de 3 preguntas de un toque (vence hoy). */
function seedRepaso(st: ProgramaEstado, unitId: string): Repaso {
  const unit = UNITS.find((u) => u.id === unitId)!;
  const id = `rep-${unitId}`;
  const preguntas = [
    { id: `${id}-1`, enunciado: 'El ciudadano llega molesto. ¿Qué haces primero?', opciones: ['Explicar el trámite', 'Escuchar hasta que termine', 'Pedir el documento'], ok: 1 },
    { id: `${id}-2`, enunciado: '¿Qué frase valida la emoción?', opciones: ['Cálmese, por favor', 'Entiendo que esté molesto', 'Eso no es culpa mía'], ok: 1 },
    { id: `${id}-3`, enunciado: 'No sabes un plazo. ¿Qué dices?', opciones: ['Lo confirmo y le escribo hoy', 'Unos ocho días', 'Pregunte en otra ventanilla'], ok: 0 },
  ];
  for (const p of preguntas) st.correctas.set(p.id, p.ok);
  return {
    id,
    unitId,
    titulo: unit.titulo,
    habilidad: UNIT_SKILL[unitId]?.habilidad ?? 'socioemocional',
    venceEn: new Date(new Date().setHours(16, 30, 0, 0)).toISOString(),
    duracionMin: 2,
    preguntas: preguntas.map(({ ok: _ok, ...p }) => p),
  };
}

function seedProgress(st: ProgramaEstado, userId: string): UserProgress {
  const base: UserProgress = {
    xpBase: 0,
    log: [],
    dias: new Set(),
    mejor: 0,
    habilidades: structuredClone(SKILLS_BASE),
    repasos: [],
    recordatorio: { ...REMINDER_DEFAULT },
    reporteXpDia: null,
  };
  const at = (d: Date, h: number) => new Date(new Date(d).setHours(h, 15, 0, 0)).toISOString();
  if (userId === DEMO_USER_ID) {
    // Laura: 5 días hábiles seguidos (hoy aún no), 320 XP, nivel 3.
    const days = habilesAntes(5);
    for (const d of days) base.dias.add(dayKey(d));
    base.mejor = 9;
    base.log = [
      { motivo: 'practica_validada', xp: XP_REGLAS.practica_validada, en: at(days[0]!, 11) },
      { motivo: 'practica_enviada', xp: XP_REGLAS.practica_enviada, en: at(days[1]!, 9) },
      { motivo: 'leccion_completada', xp: XP_REGLAS.leccion_completada, en: at(days[2]!, 8) },
      { motivo: 'quiz_perfecto', xp: XP_REGLAS.quiz_perfecto, en: at(days[2]!, 8) },
      { motivo: 'leccion_completada', xp: XP_REGLAS.leccion_completada, en: at(days[3]!, 8) },
      { motivo: 'actividad_asistida', xp: XP_REGLAS.actividad_asistida, en: at(days[3]!, 14) },
      { motivo: 'repaso_completado', xp: XP_REGLAS.repaso_completado, en: at(days[4]!, 7) },
    ];
    base.xpBase = 320 - base.log.reduce((s, x) => s + x.xp, 0);
    base.habilidades = [skill('tecnica', 1, 5, 2), skill('socioemocional', 2, 4, 1), skill('estrategica', 1, 3, 0)];
    base.repasos = [seedRepaso(st, 'un-1')];
  } else if (userId === DEMO_CERT_USER_ID) {
    // Andrea: certificada, racha larga y repaso pendiente.
    const days = habilesAntes(12).slice(1);
    for (const d of [new Date(), ...days]) base.dias.add(dayKey(d));
    base.mejor = 14;
    base.log = [
      { motivo: 'repaso_completado', xp: XP_REGLAS.repaso_completado, en: new Date().toISOString() },
      { motivo: 'practica_validada', xp: XP_REGLAS.practica_validada, en: at(days[0]!, 10) },
      { motivo: 'actividad_asistida', xp: XP_REGLAS.actividad_asistida, en: at(days[1]!, 15) },
    ];
    base.xpBase = 760 - base.log.reduce((s, x) => s + x.xp, 0);
    base.habilidades = [skill('tecnica', 2, 6, 4), skill('socioemocional', 3, 3, 3, true), skill('estrategica', 1, 3, 1)];
    base.repasos = [seedRepaso(st, 'un-2')];
  }
  base.log.sort((a, b) => Date.parse(a.en) - Date.parse(b.en));
  return base;
}

function seedActivities(): Activity[] {
  const nextWeekday = (dow: number, h: number) => {
    const d = new Date();
    d.setDate(d.getDate() + ((dow - d.getDay() + 7) % 7 || 7));
    d.setHours(h, 0, 0, 0);
    return d.toISOString();
  };
  const common = {
    entityId: ENTITY.id,
    autor: ENLACE,
    propuestaIa: true,
    revisadaPor: CONTENIDO,
    motivoRechazo: null,
    creadoEn: ago(6 * DAY),
  };
  return [
    {
      ...common,
      id: 'act-1',
      idea: 'lunes al parque con gestores',
      titulo: 'Caminata de escucha con gestores',
      objetivo: 'Practicar la escucha activa fuera de la ventanilla.',
      habilidad: 'socioemocional',
      duracionMin: 45,
      fecha: nextWeekday(1, 7),
      lugar: 'Parque frente al SuperCADE CAD',
      pasos: ['Parejas de gestores', 'Uno cuenta un caso difícil, el otro solo escucha', 'Cambian de rol', 'Cierre: una frase que sirvió'],
      materiales: ['Tarjetas con frases'],
      comoSeMide: 'Asistencia y una frase por pareja.',
      estado: 'aprobada',
      asistentes: 12,
    },
    {
      ...common,
      id: 'act-2',
      idea: 'simulacro de pico de demanda el sábado',
      titulo: 'Simulacro de pico de demanda',
      objetivo: 'Redistribuir turnos cuando la fila crece.',
      habilidad: 'estrategica',
      duracionMin: 30,
      fecha: nextWeekday(6, 7),
      lugar: 'Sala de capacitación',
      pasos: ['Fila simulada de 30 personas', 'El coordinador reasigna ventanillas', 'Disculpa breve a la fila', 'Qué cambiaríamos'],
      materiales: ['Fichas de turno', 'Cronómetro'],
      comoSeMide: 'Tiempo de espera antes y después del ajuste.',
      estado: 'aprobada',
      asistentes: 8,
    },
    {
      ...common,
      id: 'act-3',
      idea: 'repaso de protocolos en 15 minutos antes de abrir',
      titulo: 'Protocolo del día',
      objetivo: 'Repasar un protocolo del manual antes de abrir.',
      habilidad: 'tecnica',
      duracionMin: 15,
      fecha: nextWeekday(3, 7),
      lugar: 'Punto de atención',
      pasos: ['Leer el protocolo en voz alta', 'Un ejemplo real', 'Una duda por persona'],
      materiales: ['Manual de servicio a la ciudadanía v3'],
      comoSeMide: 'Asistencia.',
      estado: 'aprobada',
      asistentes: 20,
    },
    {
      ...common,
      id: 'act-4',
      idea: 'taller de lenguaje claro',
      titulo: 'Taller de lenguaje claro',
      objetivo: 'Explicar trámites sin siglas.',
      habilidad: 'tecnica',
      duracionMin: 60,
      fecha: null,
      lugar: null,
      pasos: ['Elegir 3 trámites', 'Reescribirlos sin siglas'],
      materiales: [],
      comoSeMide: 'Textos reescritos.',
      estado: 'en_revision',
      revisadaPor: null,
      asistentes: 0,
    },
  ];
}

function seedReports(st: ProgramaEstado): void {
  const r1: Report = {
    id: 'rep-1',
    entityId: ENTITY.id,
    autor: null,
    texto: 'Un ciudadano pidió un certificado que no existe en el SUIT. No sabía qué decirle. Su cédula [dato tapado].',
    canal: 'presencial',
    puntoId: 'p-americas',
    sugerenciaIa: { categoria: 'tramite_confuso', habilidad: 'tecnica', resumen: 'Pide un certificado que no existe.', posibleCaso: true, riesgo: false },
    estado: 'respondido',
    respuesta: 'Gracias. Ese certificado se reemplazó por otro: lo agregamos como caso de práctica.',
    atendidoPor: CONTENIDO,
    caseId: null,
    creadoEn: ago(4 * DAY),
  };
  const r2: Report = {
    id: 'rep-2',
    entityId: ENTITY.id,
    autor: null,
    texto: 'Se cayó el sistema de turnos dos horas y la fila se desesperó.',
    canal: 'presencial',
    puntoId: 'p-americas',
    sugerenciaIa: { categoria: 'falla_de_sistema', habilidad: 'estrategica', resumen: 'Caída del sistema de turnos.', posibleCaso: false, riesgo: false },
    estado: 'en_revision',
    respuesta: null,
    atendidoPor: null,
    caseId: null,
    creadoEn: ago(1 * DAY),
  };
  for (const r of [r1, r2]) {
    st.reportes.set(r.id, r);
    st.reporteDe.set(r.id, DEMO_USER_ID);
  }
}

const estados = new WeakMap<MockDb, ProgramaEstado>();

/** Estado del programa ligado a la base simulada (se reinicia con `resetMockData`). */
export function programaEstado(db: MockDb): ProgramaEstado {
  let st = estados.get(db);
  if (!st) {
    st = {
      progreso: new Map(),
      correctas: new Map(),
      sesiones: new Map(),
      apoyoUsos: [],
      reportes: new Map(),
      reporteDe: new Map(),
      actividades: new Map(seedActivities().map((a) => [a.id, a])),
      asistencia: new Map(),
      puntos: PUNTOS,
    };
    seedReports(st);
    estados.set(db, st);
  }
  return st;
}

// ---------- reglas ----------
export function nivelGeneral(xp: number): GeneralLevel {
  let i = 0;
  while (i + 1 < XP_NIVELES.length && xp >= XP_NIVELES[i + 1]!) i++;
  return { nivel: i + 1, xpNivel: XP_NIVELES[i]!, xpSiguiente: XP_NIVELES[i + 1] ?? null };
}

/** Días hábiles seguidos con actividad; si hoy aún no hay, cuenta desde el día hábil anterior. */
export function racha(dias: Set<string>, mejor: number, now = new Date()): Streak {
  const hoyHecho = dias.has(dayKey(now));
  let d = hoyHecho ? new Date(now) : prevHabil(now);
  let n = 0;
  while (dias.has(dayKey(d))) {
    n++;
    d = prevHabil(d);
  }
  const keys = [...dias].sort();
  const last = keys.at(-1);
  return {
    dias: n,
    mejor: Math.max(mejor, n),
    hoyHecho,
    ultimaActividad: last ? new Date(`${last}T12:00:00`).toISOString() : null,
  };
}

const TAPAR = [
  /[\w.+-]+@[\w-]+\.[\w.]+/g, // correos
  /\b(?:\+?57\s?)?3\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g, // celulares
  /\b\d{1,3}(?:[.\s]?\d{3}){2,3}\b/g, // cédulas y teléfonos fijos
  /\b(?:[Dd]on|[Dd]oña|[Ss]eñora?|[Ss]ra?\.?)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?/g, // nombres con trato
];
/** Tapa datos del ciudadano antes de guardar (como la API: reglas en código, antes de la IA). */
export const taparDatos = (texto: string) => TAPAR.reduce((t, re) => t.replace(re, '[dato tapado]'), texto);

function triage(texto: string): Report['sugerenciaIa'] {
  const t = texto.toLowerCase();
  const riesgo = /amenaz|golpe|arma|agredi|pegar|matar/.test(t);
  const categoria: ReportCategory = riesgo || /grit|insult|agresiv|exaltad/.test(t)
    ? 'ciudadano_agresivo'
    : /sistema|se cay|plataforma|turnos/.test(t)
      ? 'falla_de_sistema'
      : /silla|rampa|sordo|ciego|discapacidad|lengua de señas/.test(t)
        ? 'accesibilidad'
        : /tr[aá]mite|requisito|certificado|suit/.test(t)
          ? 'tramite_confuso'
          : /protocolo|no sab[ií]a/.test(t)
            ? 'fuera_de_protocolo'
            : 'otro';
  const habilidad: Skill = categoria === 'ciudadano_agresivo' ? 'socioemocional' : categoria === 'falla_de_sistema' ? 'estrategica' : 'tecnica';
  return { categoria, habilidad, resumen: texto.slice(0, 120), posibleCaso: categoria !== 'falla_de_sistema', riesgo };
}

const addMonths = (iso: string, m: number) => {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + m);
  return d.toISOString();
};

export interface ProgramaServidorCtx {
  db: () => MockDb;
  me: () => MockUser;
}

/**
 * Endpoints del servidor público. Se esparcen sobre los `pendiente(...)` de `mock/index.ts`
 * (por eso el tipo es parcial).
 */
export function programaServidorMock({ db, me }: ProgramaServidorCtx): Partial<ApiClient> {
  const st = () => programaEstado(db());
  const prog = (userId = me().id) => {
    const s = st();
    let p = s.progreso.get(userId);
    if (!p) {
      p = seedProgress(s, userId);
      s.progreso.set(userId, p);
    }
    return p;
  };
  const xpTotal = (p: UserProgress) => p.xpBase + p.log.reduce((s, x) => s + x.xp, 0);
  const ganar = (p: UserProgress, motivo: XpMotivo) => {
    const xp = XP_REGLAS[motivo];
    p.log.push({ motivo, xp, en: new Date().toISOString() });
    return xp;
  };
  const marcarHoy = (p: UserProgress) => {
    p.dias.add(dayKey(new Date()));
    p.mejor = racha(p.dias, p.mejor).mejor;
  };
  const insignia = (userId: string): MyProgressResponse['insignia'] => {
    const cert = db().certificates.get(userId);
    if (!cert) return null;
    const venceEn = cert.venceEn ?? addMonths(cert.emitidoEn, VIGENCIA_CERTIFICADO_MESES);
    return {
      nombre: BADGE_NOMBRE,
      certificateId: cert.id,
      codigo: cert.codigo ?? cert.id,
      emitidaEn: cert.emitidoEn,
      venceEn,
      vigente: Date.parse(venceEn) > Date.now(),
    };
  };
  const visible = (a: Activity) => a.estado === 'aprobada' && a.entityId === me().entityId;

  return {
    myProgress: async () => {
      const u = me();
      const p = prog(u.id);
      const xp = xpTotal(p);
      return {
        xp,
        nivelGeneral: nivelGeneral(xp),
        racha: racha(p.dias, p.mejor),
        habilidades: p.habilidades,
        insignia: insignia(u.id),
        repasosHoy: p.repasos,
        recordatorio: p.recordatorio,
        xpReciente: [...p.log].reverse().slice(0, 10),
      };
    },
    updateReminder: async (body) => {
      const p = prog();
      p.recordatorio = { ...body, dias: [...new Set(body.dias)].sort() };
      return p.recordatorio;
    },
    answerRepaso: async (repasoId, { respuestas }) => {
      const p = prog();
      const rep = p.repasos.find((r) => r.id === repasoId);
      if (!rep) throw new ApiError(404, 'repaso_no_encontrado', 'No encontramos ese repaso');
      const correctas = rep.preguntas.map((q) => ({ preguntaId: q.id, opcion: st().correctas.get(q.id) ?? 0 }));
      const aciertos = respuestas.filter((r) => correctas.some((c) => c.preguntaId === r.preguntaId && c.opcion === r.opcion)).length;
      p.repasos = p.repasos.filter((r) => r.id !== repasoId);
      const xpGanada = ganar(p, 'repaso_completado');
      marcarHoy(p);
      return { aciertos, total: rep.preguntas.length, correctas, xpGanada, racha: racha(p.dias, p.mejor) };
    },
    startSession: async ({ sesionId, tipo, dispositivo, refId }) => {
      const u = me();
      if (!st().sesiones.has(sesionId)) {
        st().sesiones.set(sesionId, { userId: u.id, tipo, dispositivo, refId: refId ?? null, inicio: new Date().toISOString(), puntaje: null });
      }
      // Abrir una lección, clase o práctica cuenta para la racha (simplificación del mock).
      if (tipo === 'leccion' || tipo === 'clase' || tipo === 'practica') marcarHoy(prog(u.id));
      return { ok: true as const };
    },
    rateSession: async (sesionId, { puntaje }) => {
      const s = st().sesiones.get(sesionId);
      if (!s || s.userId !== me().id) throw new ApiError(404, 'sesion_no_encontrada', 'No encontramos esa sesión');
      s.puntaje = puntaje;
      return { ok: true as const };
    },
    apoyoContent: async () => structuredClone(APOYO_RESPALDO),
    apoyoUso: async (body) => {
      st().apoyoUsos.push({ ...body, userId: me().id, en: new Date().toISOString() });
      return { ok: true as const };
    },
    createReport: async (body) => {
      const u = me();
      if (body.puntoId && !st().puntos.some((p) => p.id === body.puntoId)) throw new ApiError(400, 'punto_invalido', 'Ese punto no existe');
      const texto = taparDatos(body.texto.trim());
      const reporte: Report = {
        id: nextId('rep'),
        entityId: u.entityId,
        autor: body.mostrarNombre ? { id: u.id, nombre: u.nombre } : null,
        texto,
        canal: body.canal ?? null,
        puntoId: body.puntoId ?? null,
        sugerenciaIa: triage(texto),
        estado: 'nuevo',
        respuesta: null,
        atendidoPor: null,
        caseId: null,
        creadoEn: new Date().toISOString(),
      };
      st().reportes.set(reporte.id, reporte);
      st().reporteDe.set(reporte.id, u.id);
      const p = prog(u.id);
      const hoy = dayKey(new Date());
      if (p.reporteXpDia !== hoy) {
        ganar(p, 'reporte_enviado');
        p.reporteXpDia = hoy;
      }
      return { reporte };
    },
    myReports: async () => {
      const id = me().id;
      const reportes = [...st().reportes.values()]
        .filter((r) => st().reporteDe.get(r.id) === id)
        .sort((a, b) => Date.parse(b.creadoEn) - Date.parse(a.creadoEn));
      return { reportes };
    },
    myActivities: async () => {
      const actividades = [...st().actividades.values()]
        .filter(visible)
        .sort((a, b) => Date.parse(a.fecha ?? a.creadoEn) - Date.parse(b.fecha ?? b.creadoEn));
      return { actividades };
    },
    attendActivity: async (activityId) => {
      const u = me();
      const a = st().actividades.get(activityId);
      if (!a || !visible(a)) throw new ApiError(404, 'actividad_no_encontrada', 'No encontramos esa actividad');
      const quienes = st().asistencia.get(a.id) ?? new Set<string>();
      if (!quienes.has(u.id)) {
        quienes.add(u.id);
        st().asistencia.set(a.id, quienes);
        a.asistentes += 1;
        ganar(prog(u.id), 'actividad_asistida');
      }
      return { actividad: a };
    },
    puntos: async () => ({ puntos: st().puntos }),
  };
}
