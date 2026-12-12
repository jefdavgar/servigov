import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/** Vacío en `.env` cuenta como no definido. */
const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional());
const optionalUrl = z.preprocess((v) => (v === '' ? undefined : v), z.url().optional());

/**
 * Variables de entorno (ver `.env.example`). En desarrollo todas son opcionales:
 * sin `DATABASE_URL` se usa PGlite; sin llaves de IA o voz, los servicios responden con dobles.
 * En producción se exigen las que no tienen alternativa.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().positive().default(8787),
    DATABASE_URL: optional,
    /** Carpeta de PGlite cuando no hay DATABASE_URL (por defecto `.data/pglite` en la raíz). */
    PGLITE_DIR: optional,
    ANTHROPIC_API_KEY: optional,
    CLAUDE_MODEL_FAST: optional,
    CLAUDE_MODEL_EVAL: optional,
    ELEVENLABS_API_KEY: optional,
    ELEVENLABS_VOICE_TUTOR: optional,
    CROMA_API_KEY: optional,
    COMPOSIO_API_KEY: optional,
    /** Usuario de Composio con Gmail conectado y, si hay varias, la cuenta conectada. */
    COMPOSIO_USER_ID: optional,
    COMPOSIO_CONNECTED_ACCOUNT_ID: optional,
    /** Versión fechada del toolkit de Gmail en Composio (p. ej. 20251027_00); vacío = la última. */
    COMPOSIO_GMAIL_VERSION: optional,
    /** consola (solo desarrollo) | smtp | composio. Vacío: composio con COMPOSIO_API_KEY, smtp con SMTP_URL, consola en desarrollo. */
    MENSAJERIA: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['consola', 'smtp', 'composio']).optional()),
    CLICKHOUSE_URL: optionalUrl,
    /** 1 = el tablero del programa muestra los datos de ejemplo (`demo-`, `datosDeEjemplo: true`). */
    ANALITICA_DEMO: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['0', '1']).default('0')),
    SMTP_URL: optional,
    EMAIL_FROM: optional,
    APP_URL: z.preprocess((v) => (v === '' ? undefined : v), z.url().default('http://localhost:5173')),
    SESSION_SECRET: optional,
    /**
     * Código fijo de 6 dígitos SOLO para las cuentas ficticias de la demo (`@tramites.example`).
     * Sirve para entrar a la demo sin correo. Nunca aplica a correos reales.
     */
    DEMO_CODIGO: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{6}$/).optional()),
    /** Carpeta con la web construida (`apps/web/dist`): la API la sirve en el mismo dominio. */
    WEB_DIST: optional,
    /** Agendamiento de las 3 sesiones: local (por defecto) | graph (Microsoft 365, esqueleto). Ver docs/agendamiento.md. */
    AGENDA_PROVIDER: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['local', 'graph']).default('local')),
    /** Personas por franja (por defecto 20). */
    AGENDA_CUPO: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().positive().optional()),
    AGENDA_GRAPH_TENANT_ID: optional,
    AGENDA_GRAPH_CLIENT_ID: optional,
    AGENDA_GRAPH_CLIENT_SECRET: optional,
    AGENDA_GRAPH_CALENDAR_USER: optional,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    // Sin ANTHROPIC_API_KEY la IA queda simulada (lo dice la API en /health y en la interfaz).
    for (const key of ['DATABASE_URL', 'SESSION_SECRET'] as const) {
      if (!env[key]) ctx.addIssue({ code: 'custom', message: `${key} es obligatoria en producción`, path: [key] });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

/** Carga `.env` de la raíz del repo si existe (nunca se sube) y valida. */
export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => {
  const dotenv = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (source === process.env && existsSync(dotenv)) process.loadEnvFile(dotenv);
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Variables de entorno inválidas:\n${detail}`);
  }
  return parsed.data;
};
