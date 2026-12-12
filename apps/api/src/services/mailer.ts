import type { MailMessage, Mensajero } from './mensajeria';

/*
 * Plantillas de los avisos y doble de pruebas. El envío vive en `mensajeria.ts`
 * (consola en desarrollo, SMTP o Composio).
 */

export type { MailMessage } from './mensajeria';
/** Nombre anterior de la interfaz (la app la recibe como `deps.mailer`). */
export type Mailer = Mensajero;

/** Doble para pruebas: guarda los mensajes. */
export function createMemoryMailer(): Mailer & { outbox: MailMessage[] } {
  const outbox: MailMessage[] = [];
  return {
    variante: 'memoria',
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
