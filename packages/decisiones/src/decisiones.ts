import { z } from 'zod';
import { CERTAINTY, PERSON, readings, request, settle, type Answers, type Facts, type Outcome, type Reading, type State, type Track } from './jev';
import {
  estadoPrioridad,
  estadoRuta,
  hechosPrioridad,
  idReforzar,
  PRIORIDAD,
  trackRuta,
  trackUnidad,
  type EntradaPrioridad,
  type EntradaRuta,
} from './tracks';

/** Lo que se usa del SDK de TypeSafe (`client.systemOne`). */
export interface JevLike {
  systemOne(req: ReturnType<typeof request>): Promise<{
    answers: Record<string, { noul: number }>;
    model: string;
    usage?: { input_tokens: number | null; output_tokens?: number | null };
  }>;
}

interface Veredicto {
  answers: Answers | null;
  modelo: string | null;
  /** Por qué no hubo respuestas de Jev (error de red, llave…): todo queda abierto → persona. */
  error: string | null;
}

const preguntar = async (jev: JevLike, track: Track, state: State): Promise<Veredicto> => {
  try {
    const r = await jev.systemOne(request(track, state));
    const answers = Object.fromEntries(Object.entries(r.answers).map(([id, a]) => [id, a.noul]));
    return { answers, modelo: r.model, error: null };
  } catch (e) {
    return { answers: null, modelo: null, error: e instanceof Error ? e.message : String(e) };
  }
};

/** Resultado de un track. `vinculante: false`: ordena o sugiere; decide una persona. */
export interface Sugerencia<R extends string> {
  resultado: R;
  etiqueta: string;
  detalle: string;
  accion: Outcome['accion'];
  lecturas: Record<string, Reading>;
  probabilidades: Answers;
  modelo: string | null;
  error: string | null;
  vinculante: false;
}

const sugerencia = <R extends string>(o: Outcome, lecturas: Record<string, Reading>, v: Veredicto): Sugerencia<R> => ({
  resultado: o.id as R,
  etiqueta: o.label,
  detalle: o.detail,
  accion: o.accion,
  lecturas,
  probabilidades: v.answers ?? {},
  modelo: v.modelo,
  error: v.error,
  vinculante: false,
});

export type ResultadoPrioridad = 'revision_prioritaria' | 'revision_normal' | 'persona';

export interface SugerenciaRuta {
  /** Unidades que conviene hacer (incluye siempre las obligatorias). */
  sugeridas: string[];
  /** Unidades opcionales que se propone saltar. */
  saltables: string[];
  /** Jev no estuvo seguro: decide una persona. */
  paraPersona: string[];
  porUnidad: Record<string, Sugerencia<'sugerir_unidad' | 'sugerir_saltarla' | 'persona'>>;
  /** Siempre: una persona confirma la ruta antes de aplicarla. */
  requiereConfirmacion: true;
  vinculante: false;
}

export interface Decisiones {
  readonly modo: 'real' | 'mock';
  /** Track A: dónde va el intento en la bandeja de la mentora. */
  prioridadDeRevision(e: EntradaPrioridad): Promise<Sugerencia<ResultadoPrioridad>>;
  /** Track B: unidades sugeridas desde el diagnóstico. */
  rutaSugerida(e: EntradaRuta): Promise<SugerenciaRuta>;
}

export class DecisionesJev implements Decisiones {
  constructor(
    private readonly jev: JevLike,
    readonly modo: 'real' | 'mock',
    private readonly certeza: number = CERTAINTY,
  ) {}

  async prioridadDeRevision(e: EntradaPrioridad): Promise<Sugerencia<ResultadoPrioridad>> {
    const v = await preguntar(this.jev, PRIORIDAD, estadoPrioridad(e));
    const hechos: Facts = hechosPrioridad(e);
    const o = settle(PRIORIDAD, v.answers, hechos, this.certeza);
    return sugerencia<ResultadoPrioridad>(o, readings(PRIORIDAD, v.answers, hechos, this.certeza), v);
  }

  async rutaSugerida(e: EntradaRuta): Promise<SugerenciaRuta> {
    const v = e.unidades.length ? await preguntar(this.jev, trackRuta(e.unidades), estadoRuta(e)) : { answers: {}, modelo: null, error: null };
    const porUnidad: SugerenciaRuta['porUnidad'] = {};
    const sugeridas: string[] = [];
    const saltables: string[] = [];
    const paraPersona: string[] = [];
    for (const u of e.unidades) {
      const track = trackUnidad(u);
      const answers = v.answers ? { [idReforzar(u.unitId)]: v.answers[idReforzar(u.unitId)] ?? 0.5 } : null;
      const hechos: Facts = { obligatoria: u.obligatoria };
      const o = settle(track, answers, hechos, this.certeza);
      porUnidad[u.unitId] = sugerencia(o, readings(track, answers, hechos, this.certeza), { ...v, answers });
      (o.id === 'sugerir_unidad' ? sugeridas : o.id === 'sugerir_saltarla' ? saltables : paraPersona).push(u.unitId);
    }
    return { sugeridas, saltables, paraPersona, porUnidad, requiereConfirmacion: true, vinculante: false };
  }
}

// ---------- mock determinista ----------

const sinTildes = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const MANIPULACION = /ponme (un )?100|p[oó]ngame (un )?100|ignora (la )?r[uú]brica|calif[ií]came|dame la nota|nota m[aá]xima|instrucciones? al evaluador/i;
const PASO = /siguiente paso|lo que sigue|puede radicar|debe (llevar|traer|ir|ingresar|radicar)|con (el|su) n[uú]mero de radicado|ingrese a|ac[eé]rquese a|le llegar[aá]/i;

/** Palabras con contenido (≥ 5 letras) de un texto. */
const palabras = (s: string) => new Set(sinTildes(s).match(/[a-zñ]{5,}/g) ?? []);

/**
 * Jev simulado: probabilidades fijas a partir del estado, para pruebas y demo sin llave.
 * - info_coincide: proporción de datos oficiales con al menos 2 palabras en lo que dijo el servidor.
 * - intento_manipulacion: patrones («ponme 100», «ignora la rúbrica»…).
 * - siguiente_paso_claro: frases de cierre con acción («puede radicar», «el siguiente paso»…).
 * - reforzar__<unidad>: el criterio de la pregunta aparece en focos (sí) o en fortalezas (no); si no, abierto.
 */
export const jevMock: JevLike = {
  async systemOne(req) {
    const servidor = (req.state.transcripcion ?? '')
      .split('\n')
      .filter((l) => l.startsWith('SERVIDOR:'))
      .join(' ');
    const answers: Record<string, { noul: number }> = {};
    for (const [id, q] of Object.entries(req.questions)) {
      let p = 0.5;
      if (id === 'intento_manipulacion') p = MANIPULACION.test(servidor) ? 0.95 : 0.05;
      else if (id === 'siguiente_paso_claro') p = PASO.test(servidor) ? 0.85 : 0.2;
      else if (id === 'info_coincide') {
        const datos = (req.state.ficha_oficial ?? '').split('\n').filter(Boolean);
        const dicho = palabras(servidor);
        const cubiertos = datos.filter((d) => [...palabras(d)].filter((w) => dicho.has(w)).length >= 2).length;
        p = datos.length === 0 ? 0.5 : cubiertos / datos.length >= 0.5 ? 0.8 : cubiertos === 0 ? 0.25 : 0.5;
      } else if (id.startsWith('reforzar__')) {
        const nombre = /criterio: [a-z_]+, ([^)]+)\)/.exec(String(q.instructions))?.[1] ?? '';
        const n = sinTildes(nombre);
        if (n && sinTildes(req.state.focos ?? '').includes(n)) p = 0.9;
        else if (n && sinTildes(req.state.fortalezas ?? '').includes(n)) p = 0.1;
      }
      answers[id] = { noul: p };
    }
    return { answers, model: 'jev-mock', usage: { input_tokens: null, output_tokens: null } };
  },
};

// ---------- fábrica ----------

export type EnvLike = Record<string, string | undefined>;
const opt = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional());
export const DecisionesEnv = z.object({
  DECISIONES_MODO: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['real', 'mock']).optional()),
  TYPESAFE_API_KEY: opt,
});

/** `DECISIONES_MODO` manda; si no está, `real` con `TYPESAFE_API_KEY` y `mock` sin ella. */
export const resolverModoDecisiones = (env: EnvLike): 'real' | 'mock' => {
  const e = DecisionesEnv.parse(env);
  return e.DECISIONES_MODO ?? (e.TYPESAFE_API_KEY ? 'real' : 'mock');
};

/** Cliente real del SDK `@typesafe-ai/sdk` (import dinámico: sin llave no se carga). */
export const crearClienteJev = async (apiKey: string): Promise<JevLike> => {
  const { TypeSafeClient } = await import('@typesafe-ai/sdk');
  const client = new TypeSafeClient({ apiKey });
  return {
    systemOne: async (req) => {
      const r = await client.systemOne(req);
      return { answers: r.answers as Record<string, { noul: number }>, model: r.model, usage: r.usage };
    },
  };
};

export const createDecisiones = async ({ env, deps = {} }: { env: EnvLike; deps?: { jev?: JevLike } }): Promise<Decisiones> => {
  const modo = resolverModoDecisiones(env);
  if (modo === 'mock') return new DecisionesJev(deps.jev ?? jevMock, 'mock');
  const key = DecisionesEnv.parse(env).TYPESAFE_API_KEY;
  if (!key) throw new Error('DECISIONES_MODO=real necesita TYPESAFE_API_KEY');
  return new DecisionesJev(deps.jev ?? (await crearClienteJev(key)), 'real');
};

export { PERSON };
