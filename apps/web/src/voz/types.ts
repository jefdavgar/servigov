import type { VoicePurpose } from '@servigov/contracts';

/*
 * Voz en el navegador detrás de una interfaz: la pantalla no sabe si escucha un micrófono
 * real (ElevenLabs) o una simulación. Si la voz falla, la pantalla pasa a chat.
 */

export type VozMotivo = 'sin_soporte' | 'permiso_negado' | 'sin_credencial' | 'sin_transcripcion' | 'error';

/** La voz no está disponible: la pantalla sigue por chat con este motivo. */
export class VozNoDisponible extends Error {
  readonly motivo: VozMotivo;
  constructor(motivo: VozMotivo, message: string) {
    super(message);
    this.name = 'VozNoDisponible';
    this.motivo = motivo;
  }
}

export interface VozOpciones {
  proposito: VoicePurpose;
  /** Caso, lección o diagnóstico (para la credencial y la voz del agente). */
  refId?: string;
  /** Lo que «dice» la versión simulada en cada turno (en orden). */
  guion?: readonly string[];
  /** Transcripción parcial mientras la persona habla (voz real). */
  onParcial?: (texto: string) => void;
  /** La voz falló mientras escuchaba (no al soltar): la pantalla pasa a chat. */
  onFallo?: (motivo: VozMotivo) => void;
  /**
   * Llamada sin botones (solo voz real): ElevenLabs detecta el silencio y confirma el turno
   * solo; el texto llega por `onTurnoSolo`.
   */
  manosLibres?: boolean;
  onTurnoSolo?: (texto: string) => void;
  /** Nivel del micrófono (0 a 1), unas 10 veces por segundo, para el medidor. */
  onNivel?: (nivel: number) => void;
  /** El turno se cerró y se está afinando el texto (segunda pasada). */
  onProcesando?: () => void;
  /** Lo último que dijo el personaje: contexto para la segunda pasada. */
  ultimo?: () => string | undefined;
}

/** Se canceló la escucha a propósito (pausa o silencio): no es una falla. */
export const esCancelacion = (e: unknown) => e instanceof VozNoDisponible && e.message === 'cancelado';
export const cancelado = () => new VozNoDisponible('error', 'cancelado');

export interface VozCliente {
  readonly tipo: 'simulada' | 'real';
  /** Pide el micrófono (y la credencial) y empieza a escuchar. Lanza `VozNoDisponible`. */
  escuchar(): Promise<void>;
  /** Deja de escuchar y devuelve lo transcrito. Lanza `VozNoDisponible`. */
  terminar(): Promise<{ texto: string }>;
  /** Descarta lo que se estaba escuchando. */
  cancelar(): void;
  /** Suelta el micrófono y la credencial. */
  cerrar(): void;
}

export type CrearVoz = (opciones: VozOpciones) => VozCliente;

/** Texto para la persona según el motivo; siempre ofrece seguir por chat. */
export const VOZ_MOTIVO_TEXTO: Record<VozMotivo, string> = {
  sin_soporte: 'Este navegador no permite usar el micrófono. Sigue por chat: la evaluación es la misma.',
  permiso_negado: 'No diste permiso al micrófono. Sigue por chat: la evaluación es la misma.',
  sin_credencial: 'La voz no está disponible ahora. Sigue por chat: la evaluación es la misma.',
  sin_transcripcion: 'No pudimos convertir tu voz en texto. Sigue por chat: la evaluación es la misma.',
  error: 'La voz falló. Sigue por chat: la evaluación es la misma.',
};

export const vozMotivo = (e: unknown): VozMotivo => (e instanceof VozNoDisponible ? e.motivo : 'error');
