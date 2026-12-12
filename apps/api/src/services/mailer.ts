import nodemailer from 'nodemailer';
import type { Env } from '../env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Devuelve true si el correo salió (o quedó en consola en desarrollo). */
export interface Mailer {
  send(msg: MailMessage): Promise<boolean>;
}

interface Log {
  info(msg: string): void;
  warn(msg: string): void;
  error(obj: unknown, msg: string): void;
}

/**
 * SMTP_URL → correo real. Sin SMTP_URL: en desarrollo el mensaje (con el código) se imprime
 * en consola; en pruebas y producción no se imprime nunca y se registra que no salió.
 */
export function createMailer(env: Env, log: Log = console): Mailer {
  if (env.SMTP_URL) {
    const transport = nodemailer.createTransport(env.SMTP_URL);
    const from = env.EMAIL_FROM ?? 'Servigov <no-responder@servigov.example>';
    return {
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
  if (env.NODE_ENV === 'development') {
    return {
      async send(msg) {
        log.info(`\n[correo de desarrollo, sin SMTP_URL]\nPara: ${msg.to}\nAsunto: ${msg.subject}\n${msg.text}\n`);
        return true;
      },
    };
  }
  return {
    async send(msg) {
      log.warn(`Sin SMTP_URL: no se envió el correo a ${msg.to}`);
      return false;
    },
  };
}

/** Doble para pruebas: guarda los mensajes. */
export function createMemoryMailer(): Mailer & { outbox: MailMessage[] } {
  const outbox: MailMessage[] = [];
  return {
    outbox,
    async send(msg) {
      outbox.push(msg);
      return true;
    },
  };
}

export const loginCodeMail = (to: string, nombre: string, code: string): MailMessage => ({
  to,
  subject: `${code} es tu código de Servigov`,
  text: `Hola, ${nombre}.\n\nTu código para entrar es ${code}. Vence en 10 minutos y sirve una sola vez.\nSi no lo pediste, ignora este correo.`,
});

export const invitationMail = (to: string, nombre: string, appUrl: string): MailMessage => ({
  to,
  subject: 'Te invitaron a Servigov',
  text: `Hola, ${nombre}.\n\nTu entidad te invitó a practicar atención a la ciudadanía en Servigov.\nEntra en ${appUrl}/entrar con este correo; te enviaremos un código de 6 dígitos.`,
});

export const certificateMail = (to: string, nombre: string, ruta: string, codigo: string, appUrl: string): MailMessage => ({
  to,
  subject: 'Tu certificado de Servigov está listo',
  text: `Hola, ${nombre}.\n\nTerminaste la ruta «${ruta}» y una persona validó cada práctica.\nCódigo de verificación: ${codigo}\nCualquiera puede verificarlo en ${appUrl}/certificado/${codigo}.`,
});

export const pendingReviewsMail = (to: string, nombre: string, n: number, appUrl: string): MailMessage => ({
  to,
  subject: n === 1 ? 'Tienes 1 revisión pendiente en Servigov' : `Tienes ${n} revisiones pendientes en Servigov`,
  text: `Hola, ${nombre}.\n\n${n === 1 ? 'Hay 1 práctica esperando' : `Hay ${n} prácticas esperando`} tu revisión. La IA solo propone: la nota cuenta cuando tú la validas.\nEntra en ${appUrl}/admin/revisiones.`,
});
