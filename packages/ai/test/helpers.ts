import type { ChatMessage, ChatRole, Lesson } from '@servigov/contracts';

let seq = 0;
export const msg = (role: ChatRole, texto: string, t?: string): ChatMessage => ({
  id: `m${++seq}`,
  role,
  isAi: role === 'sofia' || role === 'ciudadano',
  texto,
  ...(t ? { t } : {}),
  creadoEn: '2026-12-12T15:00:00.000Z',
});

export const LECCION: Lesson = {
  id: 'leccion-1',
  unitId: 'unidad-empatia',
  tipo: 'quiz',
  titulo: 'Escuchar antes de responder',
  contenido: { preguntas: [{ id: 'p1', texto: '¿Qué va primero?', correcta: 'reconocer la emoción' }] },
};

/** Conversación de práctica plausible sobre el caso caso-prac-01. */
export const TRANSCRIPCION_BUENA: ChatMessage[] = [
  msg('ciudadano', 'Buenos días. Vengo por lo del recibo del impuesto del local y ya es la tercera vez que vengo.', '0:00'),
  msg('servidor', 'Buenos días, señora Rosa. Entiendo su molestia, tres veces es mucho. Vamos a resolverlo hoy.', '0:12'),
  msg('ciudadano', '¿Y ese número del predio dónde lo encuentro?', '0:30'),
  msg('servidor', 'Primero entra al portal de la Secretaría de Hacienda. Luego escribe el CHIP del predio, que aparece en la escritura.', '0:45'),
  msg('ciudadano', '¿Y si me vuelve a salir error?', '1:05'),
  msg('servidor', 'Si sale error, registramos una solicitud y le doy el número de radicado para el seguimiento. ¿Le queda alguna duda?', '1:20'),
];
