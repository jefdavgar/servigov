import type { AgendaRuleCode, SesionAgenda } from '@servigov/contracts';

/*
 * Conector de agendamiento. La API y la pantalla hablan solo con esta interfaz; detrás puede estar
 * la base local (por defecto) o el sistema real de la Alcaldía (docs/agendamiento.md).
 *
 * Reparto de trabajo:
 * - Las REGLAS (horario 7:00–16:30, lunes a viernes, una por día, orden, no pasado) las aplica la API con
 *   `agendaRegla` de `@servigov/contracts`, igual para cualquier proveedor.
 * - El proveedor guarda, cuenta cupos y es atómico donde puede: si otro se llevó el último cupo, lanza
 *   `AgendaConflictoError('sin_cupo')`.
 */

/** Personas ya agendadas en una franja. */
export interface FranjaOcupada {
  fecha: string;
  hora: string;
  ocupados: number;
}

/** Quien reserva (el proveedor externo necesita nombre y correo para invitar). */
export interface Persona {
  userId: string;
  entityId: string;
  nombre: string;
  email: string;
}

export class AgendaConflictoError extends Error {
  constructor(readonly code: AgendaRuleCode) {
    super(code);
  }
}

export interface AgendaProvider {
  /** «local», «graph»… para el registro y /api/health. */
  readonly nombre: string;
  /** Personas por franja. */
  readonly capacidad: number;
  /** Ocupación por franja entre dos fechas (inclusive, «AAAA-MM-DD»). Solo las franjas con alguien. */
  disponibilidad(desde: string, hasta: string): Promise<FranjaOcupada[]>;
  /** Agenda la sesión `numero` de la persona. Lanza `AgendaConflictoError` (`sin_cupo`, `mismo_dia`, `ya_completo`). */
  reservar(persona: Persona, r: { numero: number; fecha: string; hora: string }): Promise<SesionAgenda>;
  /** Mueve una sesión agendada a otra franja, conservando su número. */
  reprogramar(persona: Persona, sesion: SesionAgenda, nueva: { fecha: string; hora: string }): Promise<SesionAgenda>;
  /** Cancela una sesión agendada (libera cupo, día y número). */
  cancelar(persona: Persona, sesion: SesionAgenda): Promise<SesionAgenda>;
  /** Sesiones agendadas de una persona, por número. */
  listarPorServidor(userId: string): Promise<SesionAgenda[]>;
  /** Sesiones agendadas de una entidad (`null` = todas), por fecha. */
  listarPorEntidad(entityId: string | null): Promise<SesionAgenda[]>;
}
