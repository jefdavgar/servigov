import {
  ApiError,
  META_ANUAL_GRADUADOS,
  SKILL_LABEL,
  SKILLS,
  type Activity,
  type ActivityFields,
  type AdminCaseDraft,
  type ApiClient,
  type EntityProgramRow,
  type MetricasBloque,
  type MetricasRetoResponse,
  type PersonRef,
  type ProgramDashboardResponse,
  type Report,
  type ReportTriage,
  type Skill,
} from '@servigov/contracts';
import { ENTITY, ago, nextId, type MockDb, type MockUser } from './data';

/*
 * Programa «Cuidadores de la Confianza» · gestión (frente web): tablero del programa con
 * 61 entidades de ejemplo, bandeja de reportes «me pasó esto» y actividades por entidad.
 * Mismas reglas que pide la spec: la IA solo sugiere o arma borradores; una persona de
 * contenido o del programa distinta al autor decide. Datos ficticios y deterministas.
 */

/** Personas nuevas del mock para entrar con estos roles. */
export const DEMO_ENLACE_ID = 'u-sergio';
export const DEMO_CONTENIDO2_ID = 'u-camila';
export const GESTION_LOGINS = [
  { rol: 'Enlace de entidad', email: 'sergio.lozano@tramites.example' },
  { rol: 'Contenido (2)', email: 'camila.ortiz@tramites.example' },
];

/** Guía de trámites y servicios: la fuente de los trámites (Croma solo complementa). */
export const BOGOTA_GUIA_TRAMITES = 'https://bogota.gov.co/servicios/guia-de-tramites-y-servicios';

type Gestion = Pick<
  ApiClient,
  | 'programDashboard'
  | 'programMetrics'
  | 'contentReports'
  | 'updateReport'
  | 'reportToCase'
  | 'proposeActivity'
  | 'entityActivities'
  | 'updateActivity'
  | 'submitActivity'
  | 'pendingActivities'
  | 'reviewActivity'
>;

export interface GestionCtx {
  db: () => MockDb;
  me: (fallback?: string) => MockUser;
  person: (id: string) => PersonRef;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// ---------- 61 entidades de ejemplo (deterministas) ----------
/** PRNG con semilla: los mismos números en cada recarga. */
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const TIPOS = ['Secretaría Distrital de', 'Instituto Distrital de', 'Unidad Distrital de', 'Fondo Distrital de', 'Empresa Distrital de', 'Agencia Distrital de'];
const TEMAS = [
  'Barrios Vecinales', 'Huertas Urbanas', 'Bibliotecas de Barrio', 'Parques de Bolsillo', 'Movilidad a Pie', 'Ferias Locales',
  'Cuidado Comunitario', 'Puntos Limpios', 'Talleres de Oficios', 'Memoria de Barrio', 'Juegos Infantiles', 'Agua de Lluvia',
  'Ciclovías de Barrio', 'Mercados Campesinos', 'Atención Animal', 'Arte en la Calle', 'Bienestar Mayor', 'Empleo Joven',
  'Vivienda Popular', 'Senderos de Cerro', 'Plazas de Mercado', 'Aulas Abiertas', 'Ruido y Convivencia', 'Huellas Verdes',
  'Comedores Vecinales', 'Ventanilla Única', 'Turnos y Filas', 'Datos Abiertos', 'Rutas Escolares', 'Música de Barrio',
  'Emprendimiento Local', 'Patrimonio Vivo', 'Arbolado Urbano', 'Reciclaje Barrial', 'Deporte Comunitario', 'Salud Cercana',
  'Lectura en Familia', 'Cultura Ciudadana', 'Espacio Público', 'Luz de Barrio', 'Atención Digital', 'Trámites Rurales',
  'Gestión del Riesgo', 'Quebradas Limpias', 'Talento Público', 'Diálogo Social', 'Huertos Escolares', 'Pagos Cercanos',
  'Mujer y Barrio', 'Juventud Activa', 'Ciencia Barrial', 'Teatro Vecinal', 'Bici Segura', 'Cuidado del Agua',
  'Oficios Verdes', 'Archivo Ciudadano', 'Hogares Seguros', 'Paz Barrial', 'Información al Ciudadano', 'Mascotas en Casa',
];

const ENTIDADES: Array<{ id: string; nombre: string; servidores: number; puntos: number }> = (() => {
  const r = rng(61);
  const list = [{ id: ENTITY.id, nombre: ENTITY.nombre, servidores: 64, puntos: 3 }];
  for (let i = 0; i < 60; i++) {
    list.push({ id: `e-${i + 2}`, nombre: `${TIPOS[i % TIPOS.length]} ${TEMAS[i]}`, servidores: 12 + Math.floor(r() * 50), puntos: 1 + Math.floor(r() * 3) });
  }
  return list;
})();

export const entityName = (id: string) => ENTIDADES.find((e) => e.id === id)?.nombre ?? 'Entidad';

const round1 = (n: number) => Math.round(n * 10) / 10;
const estadoDe = (avance: number | null): EntityProgramRow['estado'] =>
  avance === null ? 'rezagada' : avance >= 100 ? 'en_meta' : avance >= 45 ? 'en_camino' : 'rezagada';

const ROWS: EntityProgramRow[] = ENTIDADES.map((e, i) => {
  const r = rng(1000 + i);
  const meta = Math.max(1, Math.ceil(e.servidores * META_ANUAL_GRADUADOS));
  // El ritmo de cada entidad: unas van sobradas, otras apenas empiezan.
  const ritmo = i === 0 ? 0.7 : r();
  const graduadosVigentes = Math.round(meta * ritmo * 1.4);
  const avanceMetaPct = Math.min(100, Math.round((100 * graduadosVigentes) / meta));
  return {
    entityId: e.id,
    nombre: e.nombre,
    servidores: e.servidores,
    accesoPct: Math.round(45 + ritmo * 50),
    usoPct: Math.round(30 + ritmo * 55 + r() * 8),
    recurrenciaPct: Math.round(20 + ritmo * 45 + r() * 6),
    sesionesPorSemana: round1(0.8 + ritmo * 2.6),
    satisfaccion: round1(3.4 + r() * 1.4),
    graduadosVigentes,
    meta,
    avanceMetaPct,
    estado: estadoDe(avanceMetaPct),
  };
});

const weighted = (rows: EntityProgramRow[], key: 'accesoPct' | 'usoPct' | 'recurrenciaPct' | 'satisfaccion' | 'sesionesPorSemana', digits = 0) => {
  const ok = rows.filter((x) => x[key] !== null);
  const total = ok.reduce((n, x) => n + x.servidores, 0);
  if (total === 0) return null;
  const v = ok.reduce((n, x) => n + (x[key] as number) * x.servidores, 0) / total;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

// ---------- estado por base simulada (se reinicia con «Reiniciar datos de prueba») ----------
interface Estado {
  reportes: Map<string, Report>;
  actividades: Map<string, Activity>;
}
const ESTADOS = new WeakMap<MockDb, Estado>();

const triage = (categoria: ReportTriage['categoria'], habilidad: Skill, resumen: string, posibleCaso: boolean, riesgo = false): ReportTriage => ({
  categoria,
  habilidad,
  resumen,
  posibleCaso,
  riesgo,
});

const seedReports = (): Report[] => {
  const base = { canal: 'presencial' as const, puntoId: null, respuesta: null, atendidoPor: null, caseId: null };
  return [
    {
      ...base,
      id: 'rep-1',
      entityId: ENTITY.id,
      autor: null,
      texto: 'Un ciudadano llegó gritando porque su trámite no salió y dijo que me iba a esperar a la salida. El vigilante no estaba en el punto.',
      sugerenciaIa: triage('ciudadano_agresivo', 'socioemocional', 'Amenaza a la servidora al cierre del turno; sin seguridad en el punto.', true, true),
      estado: 'nuevo',
      creadoEn: ago(40 * 60_000),
    },
    {
      ...base,
      id: 'rep-2',
      entityId: 'e-7',
      autor: null,
      texto: 'Una ciudadana dijo que se iba a hacer daño si no le daban la cita hoy. Llamé a la coordinadora y la atendimos juntas.',
      sugerenciaIa: triage('ciudadano_agresivo', 'socioemocional', 'Riesgo para la ciudadana; se activó apoyo de la coordinación.', false, true),
      estado: 'nuevo',
      creadoEn: ago(DAY + 2 * HOUR),
    },
    {
      ...base,
      id: 'rep-3',
      entityId: ENTITY.id,
      autor: { id: 'u-laura', nombre: 'Laura Gómez' },
      texto: 'Una señora preguntó por el paz y salvo de valorización. En el sistema decía una cosa y en la página otra, y no supe qué decirle.',
      sugerenciaIa: triage('tramite_confuso', 'tecnica', 'Información distinta entre el sistema interno y la ficha publicada.', true),
      estado: 'nuevo',
      creadoEn: ago(3 * HOUR),
    },
    {
      ...base,
      id: 'rep-4',
      entityId: 'e-12',
      canal: 'telefonico',
      autor: null,
      texto: 'Se cayó el sistema de turnos dos horas y la fila llegó hasta la calle. Nadie sabía a quién avisar.',
      sugerenciaIa: triage('falla_de_sistema', 'estrategica', 'Caída del sistema de turnos sin protocolo de contingencia claro.', false),
      estado: 'en_revision',
      creadoEn: ago(DAY + 5 * HOUR),
    },
    {
      ...base,
      id: 'rep-5',
      entityId: 'e-3',
      autor: { id: 'u-andres', nombre: 'Andrés Rincón' },
      texto: 'Llegó un señor sordo y no teníamos intérprete ni una forma rápida de escribirle. Terminamos con papel y lápiz.',
      sugerenciaIa: triage('accesibilidad', 'tecnica', 'Atención a persona sorda sin intérprete ni apoyo escrito.', true),
      estado: 'nuevo',
      creadoEn: ago(2 * DAY),
    },
    {
      ...base,
      id: 'rep-6',
      entityId: ENTITY.id,
      autor: null,
      texto: 'Una persona me pidió saltarse el turno porque dijo que era conocida del jefe de la oficina.',
      sugerenciaIa: triage('fuera_de_protocolo', 'tecnica', 'Solicitud de trato preferente fuera del protocolo de turnos.', true),
      estado: 'respondido',
      respuesta: 'Gracias por contarlo. El turno no se salta: explica con calma el protocolo y, si insiste, llama a la coordinación.',
      atendidoPor: { id: 'u-diana', nombre: 'Diana Castro' },
      creadoEn: ago(5 * DAY),
    },
    {
      ...base,
      id: 'rep-7',
      entityId: 'e-20',
      canal: 'virtual',
      autor: null,
      texto: 'Prueba del formulario, no pasó nada.',
      sugerenciaIa: triage('otro', 'tecnica', 'Mensaje de prueba sin situación.', false),
      estado: 'descartado',
      atendidoPor: { id: 'u-diana', nombre: 'Diana Castro' },
      creadoEn: ago(6 * DAY),
    },
  ];
};

const SERGIO: PersonRef = { id: DEMO_ENLACE_ID, nombre: 'Sergio Lozano' };
const DIANA: PersonRef = { id: 'u-diana', nombre: 'Diana Castro' };

const seedActivities = (): Activity[] => {
  const nextMonday = () => {
    const d = new Date();
    d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
    d.setHours(7, 30, 0, 0);
    return d.toISOString();
  };
  const base = { revisadaPor: null, motivoRechazo: null, asistentes: 0, propuestaIa: true, materiales: [] as string[] };
  return [
    {
      ...base,
      id: 'act-1',
      entityId: ENTITY.id,
      autor: SERGIO,
      idea: 'lunes al parque con gestores',
      titulo: 'Caminata de casos con los gestores',
      objetivo: 'Practicar cómo calmar a un ciudadano molesto, caminando y conversando casos reales sin datos personales.',
      habilidad: 'socioemocional',
      duracionMin: 45,
      fecha: nextMonday(),
      lugar: 'Parque cercano al punto de atención',
      pasos: ['Respiración de 90 segundos', 'Cada gestor cuenta un caso difícil', 'En parejas: ¿qué frase funcionó?', 'Cierre: una cosa para mañana'],
      materiales: ['Tarjetas con frases para desescalar', 'Hoja de asistencia'],
      comoSeMide: 'Asistencia en la app y una pregunta de cierre.',
      estado: 'aprobada',
      revisadaPor: DIANA,
      asistentes: 14,
      creadoEn: ago(4 * DAY),
    },
    {
      ...base,
      id: 'act-2',
      entityId: ENTITY.id,
      autor: SERGIO,
      idea: 'concurso de protocolos el viernes en la tarde',
      titulo: 'Concurso de protocolos',
      objetivo: 'Repasar los protocolos del manual con preguntas rápidas por equipos.',
      habilidad: 'tecnica',
      duracionMin: 240,
      fecha: null,
      lugar: 'Sala de reuniones',
      pasos: ['Equipos de 4', 'Ronda de preguntas', 'Premio simbólico'],
      materiales: ['Preguntas impresas'],
      comoSeMide: 'Puntaje del equipo.',
      estado: 'rechazada',
      revisadaPor: DIANA,
      motivoRechazo: 'Cuatro horas sacan a la gente del servicio. Déjala en 30 minutos y mide con la asistencia, no con un puntaje.',
      creadoEn: ago(3 * DAY),
    },
    {
      ...base,
      id: 'act-3',
      entityId: ENTITY.id,
      autor: SERGIO,
      idea: 'simulacro de fila larga los martes',
      titulo: 'Simulacro de fila larga',
      objetivo: 'Ensayar cómo redistribuir turnos y avisar a la fila cuando sube la demanda.',
      habilidad: 'estrategica',
      duracionMin: 30,
      fecha: null,
      lugar: 'Punto de atención, antes de abrir',
      pasos: ['Coordinador explica el plan', 'Ensayo de 10 minutos', 'Qué falló y qué ajustamos'],
      materiales: ['Cronómetro'],
      comoSeMide: 'Tiempo hasta reorganizar la fila.',
      estado: 'en_revision',
      creadoEn: ago(20 * HOUR),
    },
    {
      ...base,
      id: 'act-4',
      entityId: 'e-5',
      autor: { id: 'u-rosa', nombre: 'Rosa Pérez' },
      idea: 'café de casos difíciles cada quince días',
      titulo: 'Café de casos difíciles',
      objetivo: 'Compartir en grupo pequeño un caso difícil y qué ayudó a resolverlo.',
      habilidad: 'socioemocional',
      duracionMin: 30,
      fecha: null,
      lugar: 'Cafetería del punto',
      pasos: ['Un caso por persona', 'Qué funcionó', 'Una frase para la cartelera'],
      comoSeMide: 'Asistencia y frases nuevas en la cartelera.',
      estado: 'en_revision',
      creadoEn: ago(2 * DAY),
    },
    {
      ...base,
      id: 'act-5',
      entityId: ENTITY.id,
      autor: DIANA,
      idea: 'repaso relámpago del protocolo de turnos',
      titulo: 'Repaso relámpago: protocolo de turnos',
      objetivo: 'Repasar en 10 minutos qué hacer si alguien pide saltarse el turno.',
      habilidad: 'tecnica',
      duracionMin: 10,
      fecha: null,
      lugar: null,
      pasos: ['Leer el protocolo', 'Dos casos rápidos', 'Pregunta de cierre'],
      comoSeMide: 'Respuestas correctas en la pregunta de cierre.',
      estado: 'en_revision',
      creadoEn: ago(5 * HOUR),
    },
  ];
};

const estadoDb = (db: MockDb): Estado => {
  let e = ESTADOS.get(db);
  if (!e) {
    e = {
      reportes: new Map(seedReports().map((r) => [r.id, r])),
      actividades: new Map(seedActivities().map((a) => [a.id, a])),
    };
    ESTADOS.set(db, e);
  }
  return e;
};

// ---------- la «IA» de las actividades (determinista en el mock) ----------
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function proposeFromIdea(idea: string, hints: { habilidad?: Skill; fecha?: string; lugar?: string; duracionMin?: number } = {}): ActivityFields {
  const low = idea.toLowerCase();
  const habilidad: Skill =
    hints.habilidad ??
    (/protocolo|tr[aá]mite|sistema|manual|requisito/.test(low) ? 'tecnica' : /fila|pico|coordin|turno|redistribu|demanda/.test(low) ? 'estrategica' : 'socioemocional');
  const dia = DIAS.findIndex((d) => low.includes(d));
  let fecha: string | null = hints.fecha ?? null;
  if (!fecha && dia > 0) {
    const d = new Date();
    d.setDate(d.getDate() + ((dia - d.getDay() + 7) % 7 || 7));
    d.setHours(7, 30, 0, 0);
    fecha = d.toISOString();
  }
  const parque = /parque/.test(low);
  const gestores = /gestor/.test(low);
  const lugar = hints.lugar ?? (parque ? 'Parque cercano al punto de atención' : null);
  const clean = idea.trim().replace(/\s+/g, ' ');
  const titulo = (parque ? `Encuentro al aire libre: ${clean}` : clean.charAt(0).toUpperCase() + clean.slice(1)).slice(0, 120);
  const pasosPorHabilidad: Record<Skill, string[]> = {
    socioemocional: ['Respiración de 90 segundos para empezar', 'Cada persona cuenta un caso difícil (sin datos del ciudadano)', 'En parejas: qué frase calmó a la persona', 'Cierre: una cosa para hacer mañana'],
    tecnica: ['Elegir un protocolo del manual', 'Dos casos cortos para aplicarlo', 'Revisar juntos la ficha en bogota.gov.co', 'Cierre: una duda para llevar a contenido'],
    estrategica: ['El coordinador explica el plan para picos de demanda', 'Ensayo de 10 minutos', 'Qué falló y qué ajustamos', 'Cierre: quién hace qué la próxima vez'],
  };
  const pasos = [...pasosPorHabilidad[habilidad]];
  if (gestores) pasos.splice(1, 0, 'Los gestores comparten cómo resolvieron un caso real');
  return {
    titulo,
    objetivo: `Fortalecer las habilidades ${SKILL_LABEL[habilidad].toLowerCase()} del equipo en una actividad corta, sin sacar a nadie del servicio.`,
    habilidad,
    duracionMin: hints.duracionMin ?? 45,
    fecha,
    lugar,
    pasos: pasos.slice(0, 10),
    materiales: ['Tarjetas con casos de la ruta', 'Hoja de asistencia', ...(parque ? ['Agua y ropa cómoda'] : [])],
    comoSeMide: 'Asistencia marcada en la app y una pregunta de cierre: ¿qué vas a hacer distinto mañana?',
  };
}

const UNIT_POR_HABILIDAD: Record<Skill, string> = { tecnica: 'un-3', socioemocional: 'un-5', estrategica: 'un-4' };

// ---------- endpoints ----------
export function programaGestion({ db, me, person }: GestionCtx): Partial<Gestion> {
  const st = () => estadoDb(db());
  const forbid = () => new ApiError(403, 'sin_permiso', 'Tu rol no tiene acceso a esta parte');
  /** Persona de la sesión con uno de los roles (sin sesión: la persona demo de `fallback`). */
  const who = (roles: Array<MockUser['rol']>, fallback: string) => {
    const u = me(fallback);
    if (!roles.includes(u.rol)) throw forbid();
    return u;
  };
  const notFound = (what: string) => new ApiError(404, 'no_encontrado', `No encontramos ${what}`);
  const clone = <T,>(x: T): T => structuredClone(x);
  const actividad = (id: string) => {
    const a = st().actividades.get(id);
    if (!a) throw notFound('esa actividad');
    return a;
  };
  const reporte = (id: string) => {
    const r = st().reportes.get(id);
    if (!r) throw notFound('ese reporte');
    if (r.estado !== 'nuevo' && r.estado !== 'en_revision') {
      throw new ApiError(409, 'transicion_invalida', 'Este reporte ya se atendió', { desde: r.estado });
    }
    return r;
  };

  return {
    programDashboard: async (query = {}) => {
      const u = who(['admin', 'enlace'], 'u-carlos');
      const rows = u.rol === 'enlace' ? ROWS.filter((r) => r.entityId === u.entityId) : ROWS;
      const ids = new Set(rows.map((r) => r.entityId));
      const servidores = rows.reduce((n, r) => n + r.servidores, 0);
      const graduados = rows.reduce((n, r) => n + r.graduadosVigentes, 0);
      const meta = rows.reduce((n, r) => n + r.meta, 0);
      const activos = rows.reduce((n, r) => n + Math.round((r.servidores * (r.usoPct ?? 0)) / 100), 0);
      const reps = [...st().reportes.values()].filter((r) => ids.has(r.entityId));
      const escala = rows.length === ROWS.length ? 1 : rows.length / ROWS.length;
      const r = rng(7);
      const res: ProgramDashboardResponse = {
        fuente: 'memoria',
        anio: Number(query.anio ?? new Date().getFullYear()),
        corte: new Date().toISOString(),
        metaAnual: META_ANUAL_GRADUADOS,
        totales: {
          servidores,
          accesoPct: weighted(rows, 'accesoPct'),
          usoPct: weighted(rows, 'usoPct'),
          recurrenciaPct: weighted(rows, 'recurrenciaPct'),
          sesionesPorSemana: weighted(rows, 'sesionesPorSemana', 1),
          satisfaccion: weighted(rows, 'satisfaccion', 1),
          graduadosVigentes: graduados,
          meta,
          avanceMetaPct: meta === 0 ? null : Math.min(100, Math.round((100 * graduados) / meta)),
          entidades: rows.length,
          puntos: u.rol === 'enlace' ? ENTIDADES.find((e) => e.id === u.entityId)?.puntos ?? 1 : 20,
        },
        entidades: rows.map((x) => ({ ...x })),
        habilidades: SKILLS.map((habilidad, i) => {
          const n3 = Math.round(activos * (0.08 + 0.04 * i + r() * 0.04));
          const n2 = Math.round(activos * (0.22 + r() * 0.1));
          return { habilidad, dominioPromedio: Math.round(48 + r() * 25 - i * 6), porNivel: [Math.max(0, activos - n2 - n3), n2, n3] as [number, number, number] };
        }),
        apoyoEnVivo: { usos: Math.round(342 * escala) || 6, ayudoPct: 78 },
        reportes: {
          nuevos: reps.filter((x) => x.estado === 'nuevo').length,
          convertidosEnCaso: reps.filter((x) => x.estado === 'convertido_en_caso').length,
          conRiesgo: reps.filter((x) => x.sugerenciaIa?.riesgo && (x.estado === 'nuevo' || x.estado === 'en_revision')).length,
        },
        datosDeEjemplo: true,
      };
      return res;
    },

    programMetrics: async (query = {}) => {
      const u = who(['admin', 'enlace'], 'u-carlos');
      const rows = u.rol === 'enlace' ? ROWS.filter((r) => r.entityId === u.entityId) : ROWS;
      const crudas = rows.map((r) => ({ r, c: conteosDeMetricas(r, ROWS.indexOf(r)) }));
      const total = crudas.reduce((t, { c }) => sumarConteos(t, c), conteosVacios());
      const res: MetricasRetoResponse = {
        fuente: 'memoria',
        anio: Number(query.anio ?? new Date().getFullYear()),
        corte: new Date().toISOString(),
        totales: { ...bloqueDeConteos(total, rows.reduce((n, r) => n + r.servidores, 0)), entidades: rows.length },
        entidades: crudas.map(({ r, c }) => ({ entityId: r.entityId, nombre: r.nombre, ...bloqueDeConteos(c, r.servidores) })),
        datosDeEjemplo: true,
      };
      return res;
    },

    contentReports: async (query = {}) => {
      who(['contenido', 'admin'], 'u-diana');
      const reportes = [...st().reportes.values()]
        .filter((r) => !query.estado || r.estado === query.estado)
        .sort((a, b) => Number(!!b.sugerenciaIa?.riesgo) - Number(!!a.sugerenciaIa?.riesgo) || Date.parse(b.creadoEn) - Date.parse(a.creadoEn));
      return { reportes: clone(reportes) };
    },

    updateReport: async (id, body) => {
      const u = who(['contenido', 'admin'], 'u-diana');
      const r = reporte(id);
      const respuesta = body.respuesta?.trim() ?? '';
      if (body.estado === 'respondido' && !respuesta) throw new ApiError(400, 'respuesta_requerida', 'Escribe la respuesta antes de enviarla');
      r.estado = body.estado;
      if (respuesta) r.respuesta = respuesta;
      if (body.estado !== 'en_revision') r.atendidoPor = person(u.id);
      return { reporte: clone(r) };
    },

    reportToCase: async (id) => {
      const u = who(['contenido', 'admin'], 'u-diana');
      const r = reporte(id);
      const s = r.sugerenciaIa;
      const habilidad = s?.habilidad ?? 'socioemocional';
      const draft: AdminCaseDraft = {
        caso: {
          id: `caso-rep-${r.id}`,
          unitId: UNIT_POR_HABILIDAD[habilidad],
          titulo: (s?.resumen ?? 'Caso desde un reporte').replace(/\.$/, '').slice(0, 120),
          personaSimulada: 'Ciudadano simulado a partir de un reporte real, sin datos de la persona.',
          situacion: r.texto,
          objetivo: 'Atender la situación con el protocolo, calmar a la persona y cerrar con un paso claro.',
          vozId: null,
          tramite: { nombre: 'Guía de trámites y servicios', url: BOGOTA_GUIA_TRAMITES, fuente: 'bogota.gov.co' },
        },
        estado: 'borrador',
        canal: r.canal ?? 'presencial',
        datosCorrectos: ['Seguir el protocolo del punto de atención.', 'Si hay riesgo, pedir apoyo a la coordinación o a seguridad.'],
        fuente: { tramite: 'Reporte «me pasó esto»', entidad: entityName(r.entityId), enlace: BOGOTA_GUIA_TRAMITES, asOf: null, ejemplo: true },
        advertencias: ['desde_reporte'],
        propuestoPor: 'ia',
        creadoPor: person(u.id),
        aprobadoPor: null,
        aprobadoEn: null,
      };
      db().sourcedCases.set(draft.caso.id, draft);
      r.estado = 'convertido_en_caso';
      r.caseId = draft.caso.id;
      r.atendidoPor = person(u.id);
      return { caso: clone(draft) };
    },

    proposeActivity: async (body) => {
      const u = who(['enlace', 'contenido', 'admin'], DEMO_ENLACE_ID);
      const fields = proposeFromIdea(body.idea, body);
      const a: Activity = {
        ...fields,
        id: nextId('act'),
        entityId: u.entityId,
        autor: person(u.id),
        idea: body.idea.trim(),
        estado: 'borrador',
        propuestaIa: true,
        revisadaPor: null,
        motivoRechazo: null,
        asistentes: 0,
        creadoEn: new Date().toISOString(),
      };
      st().actividades.set(a.id, a);
      return { actividad: clone(a) };
    },

    entityActivities: async () => {
      const u = who(['enlace', 'contenido', 'admin'], DEMO_ENLACE_ID);
      const actividades = [...st().actividades.values()]
        .filter((a) => (u.rol === 'enlace' ? a.entityId === u.entityId : a.autor.id === u.id))
        .sort((a, b) => Date.parse(b.creadoEn) - Date.parse(a.creadoEn));
      return { actividades: clone(actividades) };
    },

    updateActivity: async (id, body) => {
      const u = who(['enlace', 'contenido', 'admin'], DEMO_ENLACE_ID);
      const a = actividad(id);
      if (a.autor.id !== u.id) throw forbid();
      if (a.estado !== 'borrador' && a.estado !== 'rechazada') throw new ApiError(409, 'transicion_invalida', 'Ya está en revisión o aprobada');
      Object.assign(a, Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)));
      a.estado = 'borrador';
      return { actividad: clone(a) };
    },

    submitActivity: async (id) => {
      const u = who(['enlace', 'contenido', 'admin'], DEMO_ENLACE_ID);
      const a = actividad(id);
      if (a.autor.id !== u.id) throw forbid();
      if (a.estado !== 'borrador' && a.estado !== 'rechazada') throw new ApiError(409, 'transicion_invalida', 'Ya está en revisión o aprobada');
      a.estado = 'en_revision';
      a.motivoRechazo = null;
      return { actividad: clone(a) };
    },

    pendingActivities: async () => {
      who(['contenido', 'admin'], 'u-diana');
      const actividades = [...st().actividades.values()].filter((a) => a.estado === 'en_revision').sort((a, b) => Date.parse(a.creadoEn) - Date.parse(b.creadoEn));
      return { actividades: clone(actividades) };
    },

    reviewActivity: async (id, body) => {
      const u = who(['contenido', 'admin'], 'u-diana');
      const a = actividad(id);
      if (a.autor.id === u.id) throw new ApiError(403, 'mismo_autor', 'La revisa una persona distinta a quien la propuso');
      if (a.estado !== 'en_revision') throw new ApiError(409, 'transicion_invalida', 'Esta actividad ya no está en revisión');
      a.estado = body.decision === 'aprueba' ? 'aprobada' : 'rechazada';
      a.motivoRechazo = body.decision === 'rechaza' ? (body.motivo ?? '').trim() : null;
      a.revisadaPor = person(u.id);
      return { actividad: clone(a) };
    },
  };
}

// ---------- métricas del reto de ejemplo (derivadas de cada entidad, deterministas) ----------
interface Conteos {
  conAcceso: number; activos7d: number; activos30d: number; previos: number; volvieron: number; racha: number;
  lecciones: number; practicas: number; plN: number; plHoras: number; pl7d: number;
  nCal: number; sumaCal: number; cal4: number; vigentes: number; porVencer: number; vencidos: number;
}
const CAMPOS_CONTEOS = ['conAcceso', 'activos7d', 'activos30d', 'previos', 'volvieron', 'racha', 'lecciones', 'practicas', 'plN', 'plHoras', 'pl7d', 'nCal', 'sumaCal', 'cal4', 'vigentes', 'porVencer', 'vencidos'] as const satisfies readonly (keyof Conteos)[];
const conteosVacios = (): Conteos => Object.fromEntries(CAMPOS_CONTEOS.map((k) => [k, 0])) as unknown as Conteos;
const sumarConteos = (a: Conteos, b: Conteos): Conteos => Object.fromEntries(CAMPOS_CONTEOS.map((k) => [k, a[k] + b[k]])) as unknown as Conteos;

const conteosDeMetricas = (r: EntityProgramRow, i: number): Conteos => {
  const g = rng(5000 + i);
  const conAcceso = Math.round((r.servidores * (r.accesoPct ?? 0)) / 100);
  const activos30d = Math.round((conAcceso * (r.usoPct ?? 0)) / 100);
  const activos7d = Math.round(activos30d * (0.5 + g() * 0.2));
  const previos = Math.round(activos30d * (0.45 + g() * 0.2));
  const volvieron = Math.min(previos, Math.round(previos * (((r.recurrenciaPct ?? 0) / 100) * 0.8 + g() * 0.1)));
  const racha = Math.round(volvieron * (0.4 + g() * 0.2));
  const sesiones = Math.round((r.sesionesPorSemana ?? 0) * activos30d * 4.3);
  const nCal = Math.round(sesiones * 0.3);
  const prom = r.satisfaccion ?? 4;
  const cal4 = Math.min(nCal, Math.round(nCal * Math.min(0.95, Math.max(0.2, (prom - 2.4) / 2.6))));
  const plN = Math.round(conAcceso * (0.7 + g() * 0.2));
  const vigentes = r.graduadosVigentes;
  const porVencer = Math.round(vigentes * (0.08 + g() * 0.18));
  return {
    conAcceso, activos7d, activos30d, previos, volvieron, racha,
    lecciones: Math.round(sesiones * 0.55), practicas: Math.round(sesiones * 0.2),
    plN, plHoras: plN * (6 + g() * 40), pl7d: Math.round(plN * (0.75 + g() * 0.2)),
    nCal, sumaCal: Math.round(nCal * prom), cal4, vigentes, porVencer,
    vencidos: Math.round(r.servidores * (0.01 + g() * 0.04)),
  };
};

const bloqueDeConteos = (c: Conteos, servidores: number): MetricasBloque => {
  const pct = (n: number, d: number) => (d > 0 ? Math.round(Math.min(100, (100 * n) / d) * 10) / 10 : null);
  return {
    servidores,
    acceso: { conAcceso: c.conAcceso, activaronPct: pct(c.conAcceso, servidores), primeraLeccionHoras: c.plN > 0 ? round1(c.plHoras / c.plN) : null, empezaron7dPct: pct(c.pl7d, c.conAcceso) },
    uso: {
      activos7d: c.activos7d, activos30d: c.activos30d, activos7dPct: pct(c.activos7d, c.conAcceso), activos30dPct: pct(c.activos30d, c.conAcceso),
      leccionesPorSemana: c.conAcceso > 0 ? round1(c.lecciones / 4.3) : null, practicasPorSemana: c.conAcceso > 0 ? round1(c.practicas / 4.3) : null,
    },
    recurrencia: { volvioPct: pct(c.volvieron, c.previos), rachaPct: pct(c.racha, c.conAcceso) },
    satisfaccion: { promedio: c.nCal > 0 ? round1(c.sumaCal / c.nCal) : null, satisfechosPct: pct(c.cal4, c.nCal), calificaciones: c.nCal },
    recertificacion: { vigentes: c.vigentes, porVencer: c.porVencer, vencidos: c.vencidos },
  };
};
