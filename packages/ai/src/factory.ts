import type {
  ActivityProposer,
  CitizenSimulator,
  Evaluator,
  SpeechToText,
  TextToSpeech,
  TutorAgent,
  VoiceSessionIssuer,
} from '@servigov/contracts';
import { z } from 'zod';
import { RUBRICA, type Rubric } from './content';
import { MockActivityProposer } from './mock/actividades';
import { MockCitizen } from './mock/citizen';
import { MockEvaluator, MOCK_EVALUATOR_MODEL } from './mock/evaluator';
import { MockTutor } from './mock/tutor';
import { MockSpeechToText, MockTextToSpeech, MockVoiceSessionIssuer } from './mock/voice';
import { ClaudeActivityProposer } from './real/actividades';
import { ClaudeCitizen } from './real/citizen';
import { createClaudeClient, type ClaudeClient } from './real/claude';
import {
  ElevenLabsSpeechToText,
  ElevenLabsTextToSpeech,
  ElevenLabsVoiceSessionIssuer,
  type FetchLike,
} from './real/elevenlabs';
import { ClaudeEvaluator } from './real/evaluator';
import { ClaudeTutor } from './real/tutor';
import { claudeReportes, mockReportes, type Reportes } from './reportes';
import type { VoiceConfig } from './voice-config';

export const DEFAULT_MODEL_FAST = 'claude-haiku-5-5';
export const DEFAULT_MODEL_EVAL = 'claude-sonnet-5-5';
export const DEFAULT_STT_MODEL = 'scribe_v2';
export const DEFAULT_TTS_MODEL = 'eleven_multilingual_v2';

export type AiMode = 'mock' | 'real';

/** Vacío = no definido (así se comporta un `.env` con `CLAVE=`). */
const opt = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional());

export const AiEnv = z.object({
  AI_MODE: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['mock', 'real']).optional()),
  ANTHROPIC_API_KEY: opt,
  CLAUDE_MODEL_FAST: opt,
  CLAUDE_MODEL_EVAL: opt,
  ELEVENLABS_API_KEY: opt,
  ELEVENLABS_VOICE_TUTOR: opt,
  ELEVENLABS_VOICE_CITIZEN: opt,
  ELEVENLABS_STT_MODEL: opt,
  ELEVENLABS_TTS_MODEL: opt,
});
export type AiEnv = z.infer<typeof AiEnv>;

export type EnvLike = Record<string, string | undefined>;

/** `AI_MODE` manda; si no está, `real` cuando hay `ANTHROPIC_API_KEY` y `mock` si no. */
export const resolveAiMode = (env: EnvLike): AiMode => {
  const e = AiEnv.parse(env);
  return e.AI_MODE ?? (e.ANTHROPIC_API_KEY ? 'real' : 'mock');
};

/** Nunca modelos Fable (ni Mythos): decisión del proyecto por costo. */
export const assertAllowedModel = (model: string): string => {
  if (/fable|mythos/i.test(model)) throw new Error(`Modelo no permitido en Servigov: ${model}`);
  return model;
};

export interface Ai {
  modo: { llm: AiMode; voz: AiMode };
  modelos: { rapido: string; evaluador: string };
  rubrica: Rubric;
  tutor: TutorAgent;
  citizen: CitizenSimulator;
  evaluator: Evaluator;
  stt: SpeechToText;
  tts: TextToSpeech;
  voiceSession: VoiceSessionIssuer;
  /** Actividades propias por entidad: la IA arma el borrador (modelo rápido). */
  actividades: ActivityProposer;
  /** Reportes «me pasó esto»: triage y borrador de caso (solo sugieren). */
  reportes: Reportes;
}

export interface CreateAiOptions {
  /** Por defecto, `resolveAiMode(env)`. */
  mode?: AiMode;
  env: EnvLike;
  /** Dobles para pruebas: cliente de Claude, `fetch` de ElevenLabs y reloj. */
  deps?: { claude?: ClaudeClient; fetch?: FetchLike; now?: () => Date };
}

/**
 * Fábrica única. `mock`: determinista, sin red ni llaves. `real`: Claude (SDK oficial) y,
 * La voz va aparte: con `ELEVENLABS_API_KEY` es ElevenLabs en cualquier modo; sin ella, simulada (`modo.voz`).
 */
export const createAi = ({ mode, env, deps = {} }: CreateAiOptions): Ai => {
  const e = AiEnv.parse(env);
  const llm = mode ?? resolveAiMode(env);
  const voces: VoiceConfig = {
    vozTutora: e.ELEVENLABS_VOICE_TUTOR ?? null,
    vozCiudadano: e.ELEVENLABS_VOICE_CITIZEN ?? null,
  };

  // La voz se decide por su propia llave, sin depender del modo del LLM:
  // con ELEVENLABS_API_KEY la voz es real aunque Claude siga simulado.
  const voz = e.ELEVENLABS_API_KEY
    ? (() => {
        const eleven = {
          ...voces,
          apiKey: e.ELEVENLABS_API_KEY!,
          modeloStt: e.ELEVENLABS_STT_MODEL ?? DEFAULT_STT_MODEL,
          modeloTts: e.ELEVENLABS_TTS_MODEL ?? DEFAULT_TTS_MODEL,
          ...(deps.fetch ? { fetch: deps.fetch } : {}),
          ...(deps.now ? { now: deps.now } : {}),
        };
        return {
          modo: 'real' as const,
          stt: new ElevenLabsSpeechToText(eleven),
          tts: new ElevenLabsTextToSpeech(eleven),
          voiceSession: new ElevenLabsVoiceSessionIssuer(eleven),
        };
      })()
    : {
        modo: 'mock' as const,
        stt: new MockSpeechToText(),
        tts: new MockTextToSpeech(),
        voiceSession: new MockVoiceSessionIssuer(voces, deps.now),
      };
  const { modo: modoVoz, ...servicioVoz } = voz;

  if (llm === 'mock') {
    return {
      modo: { llm: 'mock', voz: modoVoz },
      modelos: { rapido: 'mock-rapido-v1', evaluador: MOCK_EVALUATOR_MODEL },
      rubrica: RUBRICA,
      tutor: new MockTutor(),
      citizen: new MockCitizen(),
      evaluator: new MockEvaluator(),
      actividades: new MockActivityProposer(),
      reportes: mockReportes(),
      ...servicioVoz,
    };
  }

  const rapido = assertAllowedModel(e.CLAUDE_MODEL_FAST ?? DEFAULT_MODEL_FAST);
  const evaluador = assertAllowedModel(e.CLAUDE_MODEL_EVAL ?? DEFAULT_MODEL_EVAL);
  let claude = deps.claude;
  if (!claude) {
    if (!e.ANTHROPIC_API_KEY) throw new Error('AI_MODE=real necesita ANTHROPIC_API_KEY');
    claude = createClaudeClient(e.ANTHROPIC_API_KEY);
  }

  const base = {
    modelos: { rapido, evaluador },
    rubrica: RUBRICA,
    tutor: new ClaudeTutor(claude, rapido),
    citizen: new ClaudeCitizen(claude, rapido),
    evaluator: new ClaudeEvaluator(claude, evaluador),
    actividades: new ClaudeActivityProposer(claude, rapido),
    reportes: claudeReportes(claude, rapido),
  };

  return { ...base, modo: { llm: 'real', voz: modoVoz }, ...servicioVoz };
};
