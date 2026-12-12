/** Marca «m:ss» desde el inicio de la conversación. */
export function elapsedTimestamp(startIso: string, now: Date): string {
  const secs = Math.max(0, Math.floor((now.getTime() - new Date(startIso).getTime()) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}
