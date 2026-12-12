/*
 * Calendario del programa en hora de Bogotá (UTC-5 fijo: Colombia no cambia la hora).
 * Fechas como texto «YYYY-MM-DD». Días hábiles = lunes a sábado sin festivos (horario de la red CADE).
 */

const OFFSET_MS = -5 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/** Fecha de Bogotá de un instante. */
export const fechaBogota = (d: Date): string => new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
/** «HH:MM» en Bogotá. */
export const horaBogota = (d: Date): string => new Date(d.getTime() + OFFSET_MS).toISOString().slice(11, 16);
/** 0 = domingo … 6 = sábado. */
export const diaSemana = (fecha: string): number => new Date(`${fecha}T00:00:00Z`).getUTCDay();
export const sumarDias = (fecha: string, n: number): string => new Date(new Date(`${fecha}T00:00:00Z`).getTime() + n * DIA_MS).toISOString().slice(0, 10);
/** Medianoche de Bogotá de esa fecha. */
export const inicioDiaBogota = (fecha: string): Date => new Date(`${fecha}T00:00:00-05:00`);
/** Medianoche de Bogotá del día siguiente (límite exclusivo). */
export const finDiaBogota = (fecha: string): Date => inicioDiaBogota(sumarDias(fecha, 1));

export const esDiaHabil = (fecha: string, festivos: ReadonlySet<string>): boolean => diaSemana(fecha) !== 0 && !festivos.has(fecha);

export function diaHabilAnterior(fecha: string, festivos: ReadonlySet<string>): string {
  let f = sumarDias(fecha, -1);
  while (!esDiaHabil(f, festivos)) f = sumarDias(f, -1);
  return f;
}

export function sumarDiasHabiles(fecha: string, n: number, festivos: ReadonlySet<string>): string {
  let f = fecha;
  for (let i = 0; i < n; ) {
    f = sumarDias(f, 1);
    if (esDiaHabil(f, festivos)) i++;
  }
  return f;
}

const ymd = (anio: number, mes: number, dia: number) => new Date(Date.UTC(anio, mes - 1, dia)).toISOString().slice(0, 10);
/** Ley Emiliani: si no cae en lunes, pasa al lunes siguiente. */
const alLunes = (fecha: string) => {
  const d = diaSemana(fecha);
  return d === 1 ? fecha : sumarDias(fecha, (8 - d) % 7);
};

/** Domingo de Pascua (algoritmo anónimo gregoriano). */
function pascua(anio: number): string {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(anio, mes, dia);
}

/**
 * Lista mínima de respaldo: festivos nacionales de Colombia de un año (Ley 51 de 1983).
 * La fuente preferida es `content/programa/festivos.json`.
 */
export function festivosColombia(anio: number): string[] {
  const p = pascua(anio);
  const fijos = [ymd(anio, 1, 1), ymd(anio, 5, 1), ymd(anio, 7, 20), ymd(anio, 8, 7), ymd(anio, 12, 8), ymd(anio, 12, 25)];
  const trasladables = [[1, 6], [3, 19], [6, 29], [8, 15], [10, 12], [11, 1], [11, 11]].map(([m, d]) => alLunes(ymd(anio, m!, d!)));
  // Jueves y Viernes Santo; Ascensión (+43), Corpus Christi (+64) y Sagrado Corazón (+71) ya caen en lunes.
  const pascuales = [-3, -2, 43, 64, 71].map((n) => sumarDias(p, n));
  return [...new Set([...fijos, ...trasladables, ...pascuales])].sort();
}
