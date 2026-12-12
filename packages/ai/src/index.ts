// Implementaciones de las interfaces de IA y voz de @servigov/contracts
// (TutorAgent, CitizenSimulator, Evaluator, SpeechToText, TextToSpeech, VoiceSessionIssuer).
// Uso desde la API: `const ai = createAi({ env: process.env })`.
export * from './factory';
export { CASOS, RUBRICA, getCaseContent, toCase, citizenName, CaseContent, Rubric } from './content';
export type { CaseKind, ScriptLine } from './content';
export { checkEvaluation, weightedTotal } from './evaluation-core';
export { disclosesAi, looksLikeGrade, findManipulation, renderTranscript } from './rules';
export { MockTutor } from './mock/tutor';
export { MockCitizen } from './mock/citizen';
export { MockEvaluator, MOCK_EVALUATOR_MODEL } from './mock/evaluator';
export { MockActivityProposer } from './mock/actividades';
export { ClaudeActivityProposer, ACTIVITY_ATTEMPTS } from './real/actividades';
export { MockSpeechToText, MockTextToSpeech, MockVoiceSessionIssuer } from './mock/voice';
export { ClaudeTutor } from './real/tutor';
export { ClaudeCitizen, MAX_CITIZEN_TURNS } from './real/citizen';
export { ClaudeEvaluator, EVALUATOR_ATTEMPTS } from './real/evaluator';
export { ClaudeRefusalError, createClaudeClient, type ClaudeClient } from './real/claude';
export {
  ElevenLabsSpeechToText,
  ElevenLabsTextToSpeech,
  ElevenLabsVoiceSessionIssuer,
  VoiceProviderError,
  type FetchLike,
} from './real/elevenlabs';
export { VOICE_TOKEN_TTL_MS } from './voice-config';
export { type Reportes, mockReportes, claudeReportes } from './reportes';
export { MockReportTriager, MockReportCaseDrafter, triageDeterminista, borradorDeterminista } from './reportes/mock';
export { ClaudeReportTriager, ClaudeReportCaseDrafter, ReportAiError, REPORT_AI_ATTEMPTS, tramosTapados, problemasDelBorrador } from './reportes/real';
export { NOMBRE_TAPADO, taparNombres, taparNombresConocidos, riesgoPorReglas } from './reportes/nombres';
