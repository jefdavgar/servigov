import { z } from 'zod';
import { Id, IsoDateTime } from './common';

/*
 * Agendamiento de las 3 sesiones de formación (1,5 h cada una, presencial o virtual).
 * Horario de la Alcaldía: 7:00 a 16:30, hora de Bogotá, lunes a viernes sin festivos.
 * Este archivo trae los esquemas y las REGLAS PURAS (sin E/S): las usan la API, el cliente simulado
 * y la pantalla (para deshabilitar lo que no se puede elegir). Documentado en docs/agendamiento.md.
 */

export const SESIONES_REQUERIDAS = 3;
export const SESION_DURACION_MIN = 90;
/** Inicios posibles. Cada franja dura 90 min; 13:00–13:30 queda libre para almorzar y la última termina a las 16:30. */
export const FRANJAS_HORA = ['07:00', '08:30', '10:00', '11:30', '13:30', '15:00'] as const;
/** Personas por franja (todas las entidades juntas: son los cupos de quien dicta). */
export const CUPO_POR_FRANJA = 20;
/** Bogotá no cambia de hora: UTC-5 fijo. */
const OFFSET = '-05:00';

export const AgendaFecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha AAAA-MM-DD').refine((f) => !Number.isNaN(Date.parse(`${f}T00:00:00Z`)), 'Fecha inválida');
export type AgendaFecha = z.infer<typeof AgendaFecha>;
export const AgendaHora = z.enum(FRANJAS_HORA);
export type AgendaHora = z.infer<typeof AgendaHora>;
export const SesionNumero = z.number().int().min(1).max(SESIONES_REQUERIDAS);

export const SesionEstado = z.enum(['agendada', 'cancelada']);
export type SesionEstado = z.infer<typeof SesionEstado>;

export const SesionAgenda = z.object({
  id: Id,
  userId: Id,
  entityId: Id,
  numero: SesionNumero,
  fecha: AgendaFecha,
  hora: AgendaHora,
  estado: SesionEstado,
  creadoEn: IsoDateTime,
});
export type SesionAgenda = z.infer<typeof SesionAgenda>;

// ---------- reglas ----------
export type AgendaRuleCode =
  | 'franja_invalida'
  | 'dia_no_habil'
  | 'en_el_pasado'
  | 'mismo_dia'
  | 'fuera_de_orden'
  | 'sin_cupo'
  | 'ya_completo'
  | 'no_encontrada'
  | 'sesion_pasada';

export const AGENDA_REGLA_TEXTO: Record<AgendaRuleCode, string> = {
  franja_invalida: 'Esa hora no es una franja de sesión',
  dia_no_habil: 'Solo hay sesiones de lunes a viernes, sin festivos',
  en_el_pasado: 'Esa franja ya pasó',
  mismo_dia: 'Ya tienes otra sesión ese día',
  fuera_de_orden: 'Cada sesión va después de la anterior',
  sin_cupo: 'Esa franja ya está llena',
  ya_completo: 'Ya agendaste tus 3 sesiones',
  no_encontrada: 'No encontramos esa sesión',
  sesion_pasada: 'Esa sesión ya pasó y no se cambia',
};

/** Instante de inicio de una sesión (hora de Bogotá). */
export const inicioSesion = (fecha: string, hora: string): Date => new Date(`${fecha}T${hora}:00${OFFSET}`);
/** Fecha «AAAA-MM-DD» de Bogotá de un instante. */
export const fechaDeBogota = (d: Date): string => new Date(d.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
/** 0 = domingo … 6 = sábado. */
export const diaDeSemana = (fecha: string): number => new Date(`${fecha}T00:00:00Z`).getUTCDay();
export const sumarDiasFecha = (fecha: string, n: number): string => new Date(Date.parse(`${fecha}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Lunes de la semana de esa fecha (sábado y domingo apuntan al lunes siguiente). */
export const lunesDe = (fecha: string): string => {
  const d = diaDeSemana(fecha);
  return sumarDiasFecha(fecha, d === 0 ? 1 : d === 6 ? 2 : 1 - d);
};
/** Lunes a viernes y no festivo. */
export const esDiaDeSesion = (fecha: string, festivos: ReadonlySet<string>): boolean => {
  const d = diaDeSemana(fecha);
  return d >= 1 && d <= 5 && !festivos.has(fecha);
};

/** Lo mínimo de una sesión agendada que las reglas necesitan. */
export interface SesionRef {
  numero: number;
  fecha: string;
  hora: string;
}

/** Número que toma una sesión nueva: el menor libre entre 1 y 3. null = ya están las 3. */
export const siguienteNumero = (propias: readonly SesionRef[]): number | null => {
  for (let n = 1; n <= SESIONES_REQUERIDAS; n++) if (!propias.some((p) => p.numero === n)) return n;
  return null;
};

export interface AgendaReglaInput {
  fecha: string;
  hora: string;
  /** Número que tendrá (la nueva) o conserva (la que se reprograma). */
  numero: number;
  /** Las otras sesiones agendadas de la persona (sin la que se reprograma). */
  propias: readonly SesionRef[];
  festivos: ReadonlySet<string>;
  ahora: Date;
  /** Personas ya agendadas en esa franja (sin contar a esta persona si reprograma). */
  ocupados: number;
  capacidad?: number;
}

/**
 * Reglas de una sesión (en este orden): franja válida, día hábil, no en el pasado, una por día,
 * la N+1 después de la N (y la N antes de la N+1) y cupo. null = se puede.
 */
export function agendaRegla(i: AgendaReglaInput): AgendaRuleCode | null {
  if (!(FRANJAS_HORA as readonly string[]).includes(i.hora)) return 'franja_invalida';
  if (!esDiaDeSesion(i.fecha, i.festivos)) return 'dia_no_habil';
  if (inicioSesion(i.fecha, i.hora).getTime() <= i.ahora.getTime()) return 'en_el_pasado';
  if (i.propias.some((p) => p.fecha === i.fecha)) return 'mismo_dia';
  for (const p of i.propias) {
    if (p.numero < i.numero && !(i.fecha > p.fecha)) return 'fuera_de_orden';
    if (p.numero > i.numero && !(i.fecha < p.fecha)) return 'fuera_de_orden';
  }
  if (i.ocupados >= (i.capacidad ?? CUPO_POR_FRANJA)) return 'sin_cupo';
  return null;
}

// ---------- calendario de una semana ----------
export const FranjaDia = z.object({
  hora: AgendaHora,
  capacidad: z.number().int(),
  libres: z.number().int().min(0),
  /** `pasada` y `llena` no se pueden elegir. */
  estado: z.enum(['libre', 'llena', 'pasada']),
});
export type FranjaDia = z.infer<typeof FranjaDia>;
export const DiaAgenda = z.object({ fecha: AgendaFecha, habil: z.boolean(), franjas: z.array(FranjaDia) });
export type DiaAgenda = z.infer<typeof DiaAgenda>;

/** Lunes a viernes de la semana de `desde`, con cupos libres por franja. Los festivos salen sin franjas. */
export function calendarioSemana(i: {
  desde: string;
  ahora: Date;
  festivos: ReadonlySet<string>;
  ocupados: (fecha: string, hora: string) => number;
  capacidad?: number;
}): DiaAgenda[] {
  const capacidad = i.capacidad ?? CUPO_POR_FRANJA;
  const lunes = lunesDe(i.desde);
  return Array.from({ length: 5 }, (_, k) => {
    const fecha = sumarDiasFecha(lunes, k);
    const habil = esDiaDeSesion(fecha, i.festivos);
    return {
      fecha,
      habil,
      franjas: habil
        ? FRANJAS_HORA.map((hora) => {
            const libres = Math.max(0, capacidad - i.ocupados(fecha, hora));
            const pasada = inicioSesion(fecha, hora).getTime() <= i.ahora.getTime();
            return { hora, capacidad, libres, estado: pasada ? ('pasada' as const) : libres === 0 ? ('llena' as const) : ('libre' as const) };
          })
        : [],
    };
  });
}

/** «8:30 a 10:00» para mostrar una franja. */
export const rangoFranja = (hora: string): string => {
  const [h, m] = hora.split(':').map(Number) as [number, number];
  const fin = h * 60 + m + SESION_DURACION_MIN;
  const f = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
  return `${f(h * 60 + m)} a ${f(fin)}`;
};

// ---------- endpoints ----------
export const AgendaSemanaQuery = z.object({ desde: AgendaFecha.optional() });
export type AgendaSemanaQuery = z.infer<typeof AgendaSemanaQuery>;
export const AgendaSemanaResponse = z.object({
  /** Hoy en Bogotá. */
  hoy: AgendaFecha,
  lunes: AgendaFecha,
  dias: z.array(DiaAgenda),
  requeridas: z.number().int(),
});
export type AgendaSemanaResponse = z.infer<typeof AgendaSemanaResponse>;

export const MisSesionesResponse = z.object({
  sesiones: z.array(SesionAgenda),
  requeridas: z.number().int(),
});
export type MisSesionesResponse = z.infer<typeof MisSesionesResponse>;

export const SesionRequest = z.object({ fecha: AgendaFecha, hora: AgendaHora });
export type SesionRequest = z.infer<typeof SesionRequest>;
export const SesionResponse = z.object({ sesion: SesionAgenda });
export type SesionResponse = z.infer<typeof SesionResponse>;

export const EntidadSesionesQuery = z.object({ entityId: Id.optional() });
export type EntidadSesionesQuery = z.infer<typeof EntidadSesionesQuery>;

export const ServidorSesiones = z.object({
  id: Id,
  nombre: z.string(),
  email: z.string(),
  entityId: Id,
  entidad: z.string(),
  sesiones: z.array(z.object({ numero: SesionNumero, fecha: AgendaFecha, hora: AgendaHora })),
});
export type ServidorSesiones = z.infer<typeof ServidorSesiones>;

export const EntidadSesionesResponse = z.object({
  /** null = todas las entidades (admin). */
  entityId: Id.nullable(),
  resumen: z.object({
    servidores: z.number().int(),
    completos: z.number().int(),
    enCurso: z.number().int(),
    sinAgendar: z.number().int(),
    sesiones: z.number().int(),
  }),
  servidores: z.array(ServidorSesiones),
  /** Por día, de la fecha más cercana a la más lejana. */
  dias: z.array(
    z.object({
      fecha: AgendaFecha,
      sesiones: z.array(z.object({ hora: AgendaHora, numero: SesionNumero, servidor: z.object({ id: Id, nombre: z.string(), entidad: z.string() }) })),
    }),
  ),
  /** Entidades para filtrar (solo admin; el enlace recibe []). */
  entidades: z.array(z.object({ id: Id, nombre: z.string() })),
});
export type EntidadSesionesResponse = z.infer<typeof EntidadSesionesResponse>;

/** Agrupa a los servidores en sin agendar / en curso / completos y arma la vista por día. Pura: la usan la API y el mock. */
export function resumirSesiones(servidores: readonly ServidorSesiones[]): Pick<EntidadSesionesResponse, 'resumen' | 'dias'> {
  const porDia = new Map<string, EntidadSesionesResponse['dias'][number]['sesiones']>();
  for (const s of servidores) {
    for (const x of s.sesiones) {
      const l = porDia.get(x.fecha) ?? [];
      l.push({ hora: x.hora, numero: x.numero, servidor: { id: s.id, nombre: s.nombre, entidad: s.entidad } });
      porDia.set(x.fecha, l);
    }
  }
  const dias = [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, sesiones]) => ({ fecha, sesiones: sesiones.sort((a, b) => a.hora.localeCompare(b.hora) || a.servidor.nombre.localeCompare(b.servidor.nombre)) }));
  const completos = servidores.filter((s) => s.sesiones.length >= SESIONES_REQUERIDAS).length;
  const sinAgendar = servidores.filter((s) => s.sesiones.length === 0).length;
  return {
    resumen: {
      servidores: servidores.length,
      completos,
      sinAgendar,
      enCurso: servidores.length - completos - sinAgendar,
      sesiones: servidores.reduce((n, s) => n + s.sesiones.length, 0),
    },
    dias,
  };
}
