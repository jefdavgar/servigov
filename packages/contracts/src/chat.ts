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
    /** Audio de la intervención, si fue por voz (se borra a los 30 días). */
    audioUrl: z.url().optional(),
  })
  .refine((m) => m.isAi === isAiRole(m.role), {
    message: 'isAi debe ser true solo para sofia y ciudadano',
    path: ['isAi'],
  });
export type ChatMessage = z.infer<typeof ChatMessage>;

/** Lo que envía el servidor en un turno (texto escrito o transcrito de su voz). */
export const TurnInput = z.object({
  texto: z.string().trim().min(1).max(4000),
  modo: Mode.default('chat'),
});
export type TurnInput = z.infer<typeof TurnInput>;
