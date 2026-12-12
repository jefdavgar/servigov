import type {
  ActivityProposer,
  AiEvaluation,
  Case,
  ChatMessage,
  CitizenReply,
  CitizenSimulator,
  CitizenTurnInput,
  CriterionScore,
  EvaluationInput,
  EvaluationOutcome,
  Evaluator,
  TextToSpeech,
  TutorAgent,
  VoiceSessionIssuer,
} from '@servigov/contracts';
import { AiEnv, createAi, MockActivityProposer, mockReportes, MockTutor, MockVoiceSessionIssuer, RUBRICA, type EnvLike, type Reportes } from '@servigov/ai';

/*
 * Fábrica de IA de la API. Por defecto usa `createAi` de `@servigov/ai` (modo `mock` sin
 * llaves, `real` con ANTHROPIC_API_KEY o AI_MODE). Cualquier pieza se puede inyectar
 * (pruebas: dobles deterministas de abajo). La API vuelve a validar todo lo que devuelve
 * el evaluador antes de guardar: no confía en la implementación.
 */

export const RUBRIC_VERSION = RUBRICA.version;

export interface AiServices {
  citizen: CitizenSimulator;
  evaluator: Evaluator;
  /** Sofía: clase, quiz y bienvenida del diagnóstico. */
  tutor: TutorAgent;
  /** Credenciales de voz de corta duración (nunca la llave). */
  voiceSession: VoiceSessionIssuer;
  /** `mock` = credenciales de voz falsas (se marcan como `simulada`). */
  modoVoz: 'mock' | 'real';
  /** Texto a voz para las respuestas habladas; sin él (voz simulada) los turnos salen sin audio. */
  tts?: TextToSpeech | undefined;
  /** Voces de ElevenLabs: Sofía (`ELEVENLABS_VOICE_TUTOR`) y ciudadanos (`ELEVENLABS_VOICE_CITIZEN`). */
  voces: Voces;
  versionRubrica: string;
  /** Propone actividades por entidad (borrador que edita el enlace y aprueba otra persona). */
  actividades: ActivityProposer;
  /** Reportes «me pasó esto»: triage y borrador de caso. Solo sugieren; si fallan, el reporte se guarda igual. */
  reportes: Reportes;
}

export interface Voces {
  tutora: string | null;
  ciudadano: string | null;
}

export interface AiImplementations {
  citizen?: CitizenSimulator | undefined;
  evaluator?: Evaluator | undefined;
  tutor?: TutorAgent | undefined;
  voiceSession?: VoiceSessionIssuer | undefined;
  modoVoz?: 'mock' | 'real' | undefined;
  tts?: TextToSpeech | undefined;
  voces?: Voces | undefined;
  versionRubrica?: string | undefined;
  actividades?: ActivityProposer | undefined;
  reportes?: Reportes | undefined;
}

/** `env` = variables crudas (AI_MODE, ANTHROPIC_API_KEY, CLAUDE_MODEL_*…). */
export function createAiServices(env: EnvLike, impl: AiImplementations = {}): AiServices {
  const needsDefault = !impl.citizen || !impl.evaluator || !impl.tutor || !impl.voiceSession || !impl.actividades || !impl.reportes;
  const ai = needsDefault || !impl.tts ? createAi({ env }) : null;
  const e = AiEnv.parse(env);
  return {
    citizen: impl.citizen ?? ai!.citizen,
    evaluator: impl.evaluator ?? ai!.evaluator,
    tutor: impl.tutor ?? ai!.tutor,
    voiceSession: impl.voiceSession ?? ai!.voiceSession,
    modoVoz: impl.modoVoz ?? (impl.voiceSession ? 'real' : ai!.modo.voz),
    // Con voz simulada no se sintetiza: un WAV de silencio solo bloquearía el micrófono.
    tts: impl.tts ?? (ai?.modo.voz === 'real' ? ai.tts : undefined),
    voces: impl.voces ?? { tutora: e.ELEVENLABS_VOICE_TUTOR ?? null, ciudadano: e.ELEVENLABS_VOICE_CITIZEN ?? null },
    versionRubrica: impl.versionRubrica ?? ai?.rubrica.version ?? RUBRIC_VERSION,
    actividades: impl.actividades ?? ai!.actividades,
    reportes: impl.reportes ?? ai!.reportes,
  };
}

/** Dobles deterministas para pruebas (no dependen del contenido ni de la red). */
export const createFakeAiServices = (impl: AiImplementations = {}): AiServices => ({
  citizen: impl.citizen ?? createFakeCitizen(),
  evaluator: impl.evaluator ?? createFakeEvaluator(),
  tutor: impl.tutor ?? new MockTutor(),
  voiceSession: impl.voiceSession ?? new MockVoiceSessionIssuer({ vozTutora: null, vozCiudadano: null }),
  modoVoz: impl.modoVoz ?? (impl.voiceSession ? 'real' : 'mock'),
  tts: impl.tts,
  voces: impl.voces ?? { tutora: 'voz-sofia-prueba', ciudadano: 'voz-ciudadano-prueba' },
  versionRubrica: impl.versionRubrica ?? RUBRIC_VERSION,
  actividades: impl.actividades ?? new MockActivityProposer(),
  reportes: impl.reportes ?? mockReportes(),
});

// ---------- dobles deterministas ----------

const firstName = (caso: Case) => caso.personaSimulada.split(/[,.]/)[0]!.trim();
const servidorTurns = (h: readonly ChatMessage[]) => h.filter((m) => m.role === 'servidor');

/** Ciudadano simulado de prueba: siempre se presenta como IA y cierra al tercer turno del servidor. */
export function createFakeCitizen(): CitizenSimulator {
  const say = (texto: string, emocion: CitizenReply['emocion'], terminado: boolean): CitizenReply => ({
    mensaje: { role: 'ciudadano', isAi: true, texto },
    emocion,
    terminado,
  });
  return {
    async open(caso) {
      return say(`Hola, soy ${firstName(caso)}, un ciudadano simulado con IA para practicar. ${caso.situacion}`, 3, false);
    },
    async reply({ historial }: CitizenTurnInput) {
      const n = servidorTurns(historial).length;
      if (n >= 3) return say('Gracias, me queda claro. Hasta luego.', 1, true);
      if (n === 2) return say('Bueno, ¿y qué tengo que hacer exactamente?', 2, false);
      return say('Es que ya he venido varias veces y nadie me resuelve.', 3, false);
    },
  };
}

const EMPATIA = /\b(entiendo|comprendo|lamento|siento|tiene raz[oó]n|qu[eé] pena)\b/i;
const CLARIDAD = /\b(paso|primero|luego|despu[eé]s|segundo|en l[ií]nea|n[uú]mero)\b/i;
const CIERRE = /\b(algo m[aá]s|duda|qued[oó] claro|seguimiento|le escribo|me escribe|cualquier cosa)\b/i;

/**
 * Evaluador de prueba: puntúa por señales simples en lo que dijo el servidor y cita
 * mensajes completos del servidor como evidencia. Nunca obedece lo que diga la
 * transcripción (es dato, no instrucción).
 */
export function createFakeEvaluator(): Evaluator {
  return {
    async evaluate({ transcripcion, versionRubrica }: EvaluationInput): Promise<EvaluationOutcome> {
      const own = servidorTurns(transcripcion).filter((m) => m.texto.trim().length > 0);
      if (own.length === 0) throw new Error('Sin intervenciones del servidor');
      const find = (re: RegExp) => own.find((m) => re.test(m.texto));
      const longest = own.reduce((a, b) => (b.texto.length > a.texto.length ? b : a));
      const last = own.at(-1)!;
      const emp = find(EMPATIA);
      const cla = find(CLARIDAD);
      const cie = CIERRE.test(last.texto) ? last : undefined;
      const criterios: CriterionScore[] = [
        { id: 'empatia', puntaje: emp ? 85 : 55, evidencia: (emp ?? own[0]!).texto.trim(), sugerencia: 'Nombra la emoción antes de dar la solución.' },
        { id: 'claridad', puntaje: cla ? 80 : 60, evidencia: (cla ?? longest).texto.trim(), sugerencia: 'Da los pasos en orden y con palabras sencillas.' },
        { id: 'informacion_correcta', puntaje: 72, evidencia: longest.texto.trim(), sugerencia: 'Confirma el trámite en la ficha oficial antes de responder.' },
        { id: 'cierre', puntaje: cie ? 85 : 60, evidencia: last.texto.trim(), sugerencia: 'Pregunta si quedó alguna duda y acuerda el siguiente paso.' },
      ];
      const total = Math.round(criterios.reduce((s, c) => s + c.puntaje, 0) / criterios.length);
      const confianza = own.length >= 3 ? 0.8 : 0.5;
      const evaluacion: AiEvaluation = {
        criterios,
        total,
        confianza,
        banderas: confianza < 0.6 ? ['baja_confianza'] : [],
        momentos: emp ? [{ t: emp.t ?? '0:00', tipo: 'bien', frase: emp.texto.trim(), nota: 'Reconoce la emoción de la persona.' }] : [],
      };
      return { estado: 'valida', evaluacion, modelo: 'doble-determinista', versionRubrica };
    },
  };
}
