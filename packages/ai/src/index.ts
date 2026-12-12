// Implementaciones de las interfaces de IA y voz de @servigov/contracts
// (TutorAgent, CitizenSimulator, Evaluator, SpeechToText, TextToSpeech, VoiceSessionIssuer).
export { CASOS, RUBRICA, getCaseContent, toCase, citizenName, CaseContent, Rubric } from './content';
export type { CaseKind, ScriptLine } from './content';
export { checkEvaluation, weightedTotal } from './evaluation-core';
export { disclosesAi, looksLikeGrade, findManipulation, renderTranscript } from './rules';
export { MockTutor } from './mock/tutor';
export { MockCitizen } from './mock/citizen';
export { MockEvaluator, MOCK_EVALUATOR_MODEL } from './mock/evaluator';
export { MockSpeechToText, MockTextToSpeech, MockVoiceSessionIssuer } from './mock/voice';
export { VOICE_TOKEN_TTL_MS } from './voice-config';
