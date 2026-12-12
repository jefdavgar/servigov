import nodemailer from 'nodemailer';
import type { Env } from '../env';

/*
 * Mensajería: avisos fuera de la app (código de acceso, «tienes N revisiones pendientes»,
 * certificado emitido). Solo avisa: nunca decide nada. Tres variantes detrás de una interfaz:
 *
 * - `consola`: imprime el mensaje (con el código) en la consola. SOLO en desarrollo.
 * - `smtp`: nodemailer con `SMTP_URL` y `EMAIL_FROM`.
 * - `composio`: Gmail conectado en Composio (`GMAIL_SEND_EMAIL`) con `COMPOSIO_API_KEY`.
 *
 * `send` nunca lanza: devuelve false si el mensaje no salió y lo registra.
 */

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export type MensajeroVariante = 'consola' | 'smtp' | 'composio' | 'ninguna' | 'memoria';

export interface Mensajero {
  readonly variante: MensajeroVariante;
  /** true si el mensaje salió (o quedó en consola en desarrollo). */
  send(msg: MailMessage): Promise<boolean>;
}

export interface Log {
  info(msg: string): void;
  warn(msg: string): void;
  error(obj: unknown, msg: string): void;
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

const DEFAULT_FROM = 'Servigov <no-responder@servigov.example>';

export function createConsoleMensajero(log: Log = console): Mensajero {
  return {
    variante: 'consola',
    async send(msg) {
      log.info(`\n[correo de desarrollo, no sale de este equipo]\nPara: ${msg.to}\nAsunto: ${msg.subject}\n${msg.text}\n`);
      return true;
    },
  };
}

export function createSmtpMensajero(opts: { url: string; from?: string | undefined }, log: Log = console): Mensajero {
  const transport = nodemailer.createTransport(opts.url);
  const from = opts.from ?? DEFAULT_FROM;
  return {
    variante: 'smtp',
    async send(msg) {
      try {
        await transport.sendMail({ from, ...msg });
        return true;
      } catch (err) {
        log.error(err, `No salió el correo a ${msg.to}`);
        return false;
      }
    },
  };
}

/** Composio REST v3.1 (documentación oficial consultada el 2026-12-12; ver docs/decisiones.md). */
export const COMPOSIO_EXECUTE_URL = 'https://backend.composio.dev/api/v3.1/tools/execute/GMAIL_SEND_EMAIL';

export interface ComposioOptions {
  apiKey: string;
  /** Usuario de Composio dueño de la cuenta de Gmail conectada. */
  userId?: string | undefined;
  /** Cuenta conectada concreta (si hay varias). */
  connectedAccountId?: string | undefined;
  /** Versión fechada del toolkit de Gmail (p. ej. `20251027_00`); sin ella, la última. */
  version?: string | undefined;
  fetch?: FetchLike;
}

export function createComposioMensajero(opts: ComposioOptions, log: Log = console): Mensajero {
  const doFetch: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init));
  return {
    variante: 'composio',
    async send(msg) {
      const body = {
        ...(opts.userId ? { user_id: opts.userId } : {}),
        ...(opts.connectedAccountId ? { connected_account_id: opts.connectedAccountId } : {}),
        ...(opts.version ? { version: opts.version } : {}),
        arguments: { recipient_email: msg.to, subject: msg.subject, body: msg.text },
      };
      try {
        const res = await doFetch(COMPOSIO_EXECUTE_URL, {
          method: 'POST',
          headers: { 'x-api-key': opts.apiKey, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        const out = (await res.json().catch(() => ({}))) as { successful?: boolean; error?: string | null; log_id?: string };
        if (res.ok && out.successful === true) return true;
        log.error({ status: res.status, error: out.error ?? null, logId: out.log_id ?? null }, `Composio no envió el correo a ${msg.to}`);
        return false;
      } catch (err) {
        log.error(err, `Composio no respondió (correo a ${msg.to})`);
        return false;
      }
    },
  };
}

/** Sin canal configurado fuera de desarrollo: nada sale y se registra. */
export function createNullMensajero(log: Log = console): Mensajero {
  return {
    variante: 'ninguna',
    async send(msg) {
      log.warn(`Sin mensajería configurada: no se envió el correo a ${msg.to}`);
      return false;
    },
  };
}

/**
 * `MENSAJERIA` manda (consola | smtp | composio). Si falta: composio con `COMPOSIO_API_KEY`,
 * smtp con `SMTP_URL`, consola en desarrollo y, si no, ninguna. La consola fuera de desarrollo
 * se rechaza (imprimiría códigos de acceso).
 */
export function createMensajero(env: Env, deps: { log?: Log; fetch?: FetchLike } = {}): Mensajero {
  const log = deps.log ?? console;
  const variante =
    env.MENSAJERIA ?? (env.COMPOSIO_API_KEY ? 'composio' : env.SMTP_URL ? 'smtp' : env.NODE_ENV === 'development' ? 'consola' : null);
  switch (variante) {
    case 'consola':
      if (env.NODE_ENV !== 'development') throw new Error('MENSAJERIA=consola solo se permite en desarrollo');
      return createConsoleMensajero(log);
    case 'smtp':
      if (!env.SMTP_URL) throw new Error('MENSAJERIA=smtp necesita SMTP_URL');
      return createSmtpMensajero({ url: env.SMTP_URL, from: env.EMAIL_FROM }, log);
    case 'composio':
      if (!env.COMPOSIO_API_KEY) throw new Error('MENSAJERIA=composio necesita COMPOSIO_API_KEY');
      return createComposioMensajero(
        {
          apiKey: env.COMPOSIO_API_KEY,
          userId: env.COMPOSIO_USER_ID,
          connectedAccountId: env.COMPOSIO_CONNECTED_ACCOUNT_ID,
          version: env.COMPOSIO_GMAIL_VERSION,
          ...(deps.fetch ? { fetch: deps.fetch } : {}),
        },
        log,
      );
    default:
      return createNullMensajero(log);
  }
}
