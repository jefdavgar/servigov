import { z } from 'zod';

/** Identificador opaco (uuid en la base de datos). */
export const Id = z.string().min(1);
export type Id = z.infer<typeof Id>;

/** Fecha y hora ISO 8601 (UTC o con desfase). */
export const IsoDateTime = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTime>;

/**
 * Roles de specs §2. `admin` = equipo del programa en la Secretaría General (ve todas las entidades);
 * `enlace` = enlace de una entidad (su tablero, sus servidores y sus actividades propias).
 */
export const Role = z.enum(['servidor', 'mentora', 'admin', 'contenido', 'enlace']);
export type Role = z.infer<typeof Role>;

/**
 * Canal de atención del servidor y de la ruta.
 * Supuesto (docs/decisiones.md): presencial, telefónico y virtual (chat, correo, redes).
 */
export const Channel = z.enum(['presencial', 'telefonico', 'virtual']);
export type Channel = z.infer<typeof Channel>;

/** Modo de una práctica o diagnóstico: voz siempre con alternativa por chat. */
export const Mode = z.enum(['voz', 'chat']);
export type Mode = z.infer<typeof Mode>;

/** Código de 6 dígitos enviado al correo. */
export const LoginCodeValue = z.string().regex(/^\d{6}$/, 'El código tiene 6 dígitos');

/** Correo de trabajo. */
export const WorkEmail = z.email().max(254);

/** Marca de tiempo dentro de una conversación, «m:ss». */
/** «m:ss». Acepta hasta 5 cifras de minutos: hay mensajes guardados de lecciones retomadas días después. */
export const Timestamp = z.string().regex(/^\d{1,5}:[0-5]\d$/, 'Formato m:ss');

/** Error estándar de la API. */
export const ApiErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
