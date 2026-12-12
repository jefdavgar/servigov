/** Marca «m:ss» desde el inicio de la conversación. */
export function elapsedTimestamp(startIso: string, now: Date): string {
  // Tope 999:59: una lección retomada días después no debe dar «4741:47».
  const secs = Math.min(999 * 60 + 59, Math.max(0, Math.floor((now.getTime() - new Date(startIso).getTime()) / 1000)));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** Mensaje de una conversación. Sofía y el ciudadano simulado siempre son IA: lo marca la API, no el agente. */
export function chatMessage(input: { id: string; start: string; now: Date; role: import('@servigov/contracts').ChatRole; texto: string }) {
  return {
    id: input.id,
    role: input.role,
    isAi: input.role === 'ciudadano' || input.role === 'sofia',
    texto: input.texto,
    t: elapsedTimestamp(input.start, input.now),
    creadoEn: input.now.toISOString(),
  };
}
