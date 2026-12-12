import type { VoicePurpose } from '@servigov/contracts';
import { VozNoDisponible, type VozCliente, type VozOpciones } from './types';

/** Respuestas de ejemplo por propósito (si la pantalla no trae su guion). */
const GUION: Record<VoicePurpose, readonly string[]> = {
  diagnostico: [
    'Lamento que le haya pasado otra vez, sé que le costó venir. Le explico qué falta.',
    'No quiero darle un plazo que no sea cierto. Lo confirmo y le escribo hoy antes de las 4.',
    'Son dos pasos: su documento y el recibo. Se los dejo escritos en un mensaje.',
  ],
  practica: [
    'Buenos días. Lamento mucho que le haya pasado dos veces, y más si pidió permiso para venir.',
    'Tiene razón en estar molesta. Primero confirmo la disponibilidad y le doy una fecha que sí se cumpla.',
    'Traiga su documento y el mensaje de confirmación. ¿Le quedó claro?',
  ],
  clase: ['Le diría que entiendo su molestia y que perdió el permiso del trabajo.', 'Primero la persona, después el trámite.'],
};

export interface VozSimuladaOpciones extends VozOpciones {
  /** Para probar la caída a chat: `negado` simula que la persona no da permiso. */
  permiso?: 'concedido' | 'negado';
}

/** Voz simulada: no toca el micrófono; cada turno «transcribe» la siguiente frase del guion. */
export function crearVozSimulada(opciones: VozSimuladaOpciones): VozCliente {
  const guion = opciones.guion?.length ? opciones.guion : GUION[opciones.proposito];
  let turno = 0;
  let escuchando = false;
  return {
    tipo: 'simulada',
    async escuchar() {
      if (opciones.permiso === 'negado') throw new VozNoDisponible('permiso_negado', 'Permiso de micrófono negado');
      escuchando = true;
    },
    async terminar() {
      if (!escuchando) throw new VozNoDisponible('error', 'No estaba escuchando');
      escuchando = false;
      const texto = guion[turno % guion.length]!;
      turno += 1;
      return { texto };
    },
    cancelar() {
      escuchando = false;
    },
    cerrar() {
      escuchando = false;
    },
  };
}
