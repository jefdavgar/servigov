import { z } from 'zod';
import { Id, IsoDateTime, Mode, Timestamp } from './common';

/**
 * Quién habla en una conversación.
 * `sofia` (tutora) y `ciudadano` (simulado) son IA y siempre llevan `isAi: true`.
 */
export const ChatRole = z.enum(['servidor', 'sofia', 'ciudadano', 'mentora', 'sistema']);
export type ChatRole = z.infer<typeof ChatRole>;

export const AI_ROLES = ['sofia', 'ciudadano'] as const satisfies readonly ChatRole[];

export const isAiRole = (role: ChatRole): boolean =>
  (AI_ROLES as readonly ChatRole[]).includes(role);

/**
 * Dirección de un audio: absoluta o ruta del mismo origen (`/api/voice/audio/:id`, la que
 * llena la API en los turnos por voz). Una ruta debe empezar con una sola `/`.
 */
export const AudioUrl = z.union([z.url(), z.string().regex(/^\/(?!\/)\S*$/, 'Ruta del mismo origen')]);
export type AudioUrl = z.infer<typeof AudioUrl>;

/** Ruta de la API que sirve el audio de una respuesta hablada (sesión obligatoria, solo su dueña). */
export const VOICE_AUDIO_PATH = '/api/voice/audio/:id' as const;
export const voiceAudioUrl = (id: string): string => VOICE_AUDIO_PATH.replace(':id', encodeURIComponent(id));

export const ChatMessage = z
  .object({
    id: Id,
    role: ChatRole,
    /** Obligatorio `true` para Sofía y ciudadanos simulados: la interfaz muestra «IA». */
    isAi: z.boolean(),
    texto: z.string(),
    /** Momento dentro de la conversación («m:ss»), usado por las evidencias de la evaluación. */
    t: Timestamp.optional(),
    creadoEn: IsoDateTime,
    /**
     * Audio de la intervención, si fue por voz. En las respuestas de Sofía y del ciudadano a un
     * turno con `modo: 'voz'`, la API pone `/api/voice/audio/:id` (vence a los 10 minutos y no
     * se guarda en la transcripción). El texto siempre viene: el audio es un extra.
     */
    audioUrl: AudioUrl.optional(),
  })
  .refine((m) => m.isAi === isAiRole(m.role), {
    message: 'isAi debe ser true solo para sofia y ciudadano',
    path: ['isAi'],
  });
export type ChatMessage = z.infer<typeof ChatMessage>;

/** Lo que envía el servidor en un turno (texto escrito o transcrito de su voz). */
export const TurnInput = z.object({
  texto: z.string().trim().min(1).max(4000),
  /** Canal del turno: con `voz` la API devuelve la respuesta hablada (`audioUrl`); con `chat`, nunca. */
  modo: Mode.default('chat'),
});
export type TurnInput = z.infer<typeof TurnInput>;
