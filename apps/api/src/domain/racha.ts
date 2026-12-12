import type { Streak } from '@servigov/contracts';
import { diaHabilAnterior, esDiaHabil, fechaBogota } from './calendario';

/**
 * Racha de práctica (specs §Programa 1): días hábiles seguidos (lunes a sábado, hora Bogotá) con
 * al menos una lección, práctica o repaso. Domingos y festivos no la rompen ni suman. Hoy sin
 * actividad todavía no la rompe (el día no ha terminado).
 */
export function calcularRacha(actividades: readonly Date[], ahora: Date, festivos: ReadonlySet<string>): Streak {
  if (actividades.length === 0) return { dias: 0, mejor: 0, hoyHecho: false, ultimaActividad: null };
  const dias = new Set(actividades.map(fechaBogota));
  const hoy = fechaBogota(ahora);
  const habiles = [...dias].filter((f) => esDiaHabil(f, festivos)).sort();

  let actual = 0;
  let cursor = esDiaHabil(hoy, festivos) && dias.has(hoy) ? hoy : diaHabilAnterior(hoy, festivos);
  while (dias.has(cursor)) {
    actual++;
    cursor = diaHabilAnterior(cursor, festivos);
  }

  let mejor = 0;
  let tramo = 0;
  let previo: string | null = null;
  for (const f of habiles) {
    tramo = previo !== null && diaHabilAnterior(f, festivos) === previo ? tramo + 1 : 1;
    mejor = Math.max(mejor, tramo);
    previo = f;
  }

  const ultima = actividades.reduce((a, b) => (b > a ? b : a));
  return { dias: actual, mejor: Math.max(mejor, actual), hoyHecho: dias.has(hoy), ultimaActividad: ultima.toISOString() };
}
