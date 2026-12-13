import type { VoicePurpose, VoiceSessionResponse } from './api';
import type { ChatMessage } from './chat';
import type { Channel, Id } from './common';
import type { Case, Lesson } from './entities';
import type { AiEvaluation, AiFlag } from './evaluation';

/*
 * Interfaces que implementa `packages/ai` y consume `apps/api`.
 * Reglas: Sofía y el ciudadano simulado siempre se presentan como IA (sus mensajes
 * salen con `isAi: true`); el evaluador devuelve un `AiEvaluation` validado con zod
 * y con evidencias literales (`findMissingEvidence` vacío). Las llaves viven solo en el servidor.
 */

/** Lo mínimo que la IA sabe del servidor (privacidad: sin correo). */
export interface LearnerContext {
  nombre: string;
  canal: Channel;
}

/** Mensaje que produce un agente: la API le asigna id, `creadoEn` y `t`. */
export interface AgentMessage {
  role: 'sofia' | 'ciudadano';
  isAi: true;
  texto: string;
}

// ---------- Sofía (modelo rápido) ----------
export interface TutorTurnInput {
  learner: LearnerContext;
  leccion: Lesson;
  historial: readonly ChatMessage[];
  /** Pregunta del quiz o pausa del video que se está respondiendo, si aplica. */
  preguntaId?: Id;
}

export interface TutorReply {
  mensaje: AgentMessage & { role: 'sofia' };
  /** null cuando no hay respuesta que calificar (conversación libre). */
  correcta: boolean | null;
  leccionCompletada: boolean;
}

export interface TutorAgent {
  /** Saludo inicial: se presenta como tutora con IA. */
  greet(input: Omit<TutorTurnInput, 'historial' | 'preguntaId'>): Promise<TutorReply>;
  reply(input: TutorTurnInput): Promise<TutorReply>;
}

// ---------- ciudadano simulado (modelo rápido) ----------
export interface CitizenTurnInput {
  caso: Case;
  historial: readonly ChatMessage[];
}

export interface CitizenReply {
  mensaje: AgentMessage & { role: 'ciudadano' };
  /** Intensidad emocional 1-4. */
  emocion: 1 | 2 | 3 | 4;
  /** El ciudadano da por cerrada la conversación. */
  terminado: boolean;
}

export interface CitizenSimulator {
  /** Primer mensaje del caso; aclara que es un ciudadano simulado con IA. */
  open(caso: Case): Promise<CitizenReply>;
  reply(input: CitizenTurnInput): Promise<CitizenReply>;
}

// ---------- evaluador (modelo capaz) ----------
export interface EvaluationInput {
  caso: Case;
  transcripcion: readonly ChatMessage[];
  versionRubrica: string;
}

export interface EvaluationResult {
  estado: 'valida';
  /** Ya validado con el esquema `AiEvaluation` y con evidencias literales. */
  evaluacion: AiEvaluation;
  modelo: string;
  versionRubrica: string;
}

/**
 * El evaluador no logró una propuesta válida (JSON inválido, evidencia inexistente o
 * rechazo del modelo) tras un reintento. Nunca trae nota: la mentora evalúa desde cero.
 */
export interface InvalidEvaluationResult {
  estado: 'invalida';
  evaluacion: null;
  /** Siempre incluye `evaluacion_invalida`; puede traer `intento_manipulacion`. */
  banderas: AiFlag[];
  /** Por qué se descartó cada intento (para soporte; no se muestra al servidor). */
  motivos: string[];
  intentos: number;
  modelo: string;
  versionRubrica: string;
}

export type EvaluationOutcome = EvaluationResult | InvalidEvaluationResult;

export interface Evaluator {
  evaluate(input: EvaluationInput): Promise<EvaluationOutcome>;
}

// ---------- voz ----------
export interface SpeechToTextInput {
  audio: Uint8Array;
  mimeType: string;
  /** BCP 47, por defecto «es-CO». */
  idioma?: string;
}

export interface SpeechToTextResult {
  texto: string;
  duracionMs?: number;
}

export interface SpeechToText {
  transcribe(input: SpeechToTextInput): Promise<SpeechToTextResult>;
}

export interface TextToSpeechInput {
  texto: string;
  vozId: string;
}

export interface TextToSpeechResult {
  audio: Uint8Array;
  mimeType: string;
}

/** Audio que llega por partes mientras se genera. */
export interface TextToSpeechStream {
  partes: AsyncIterable<Uint8Array>;
  mimeType: string;
}

export interface TextToSpeech {
  synthesize(input: TextToSpeechInput): Promise<TextToSpeechResult>;
  /**
   * Opcional: el audio por partes, para que empiece a sonar antes de estar completo. La promesa
   * se cumple cuando el proveedor acepta el pedido (primeros bytes en camino).
   */
  stream?(input: TextToSpeechInput): Promise<TextToSpeechStream>;
}

/** Emite credenciales de voz de corta duración para el navegador. */
export interface VoiceSessionIssuer {
  issue(input: { userId: Id; proposito: VoicePurpose; refId?: Id }): Promise<VoiceSessionResponse>;
}

// ---------- programa «Cuidadores de la Confianza» ----------
/** Arma una actividad propia de la entidad a partir de la idea del enlace. Queda en borrador. */
export interface ActivityProposerInput {
  idea: string;
  entidad: string;
  habilidad?: import('./programa').Skill;
  duracionMin?: number;
  lugar?: string;
  fecha?: string;
}
export interface ActivityProposer {
  /** Devuelve campos validados con `ActivityFields`; lanza si la IA no produce algo válido tras un reintento. */
  propose(input: ActivityProposerInput): Promise<import('./programa').ActivityFields>;
}

/** Clasifica un reporte «me pasó esto» y tapa datos personales del ciudadano. Solo sugiere. */
export interface ReportTriageResult {
  textoRedactado: string;
  triage: import('./programa').ReportTriage;
}
export interface ReportTriager {
  triage(input: { texto: string }): Promise<ReportTriageResult>;
}

/** Propone un caso de práctica (borrador) desde un reporte ya redactado; lo aprueba contenido. */
export interface CaseFromReportDraft {
  titulo: string;
  personaSimulada: string;
  situacion: string;
  objetivo: string;
}
export interface ReportCaseDrafter {
  draft(input: { textoRedactado: string; triage: import('./programa').ReportTriage }): Promise<CaseFromReportDraft>;
}
