import type { ApiClient, VoiceSessionResponse } from '@servigov/contracts';
import { crearVozSimulada } from './simulada';
import { VozNoDisponible, type VozCliente, type VozOpciones } from './types';

/**
 * Voz real: pide la credencial corta a la API (`GET /voice/session`), abre el micrófono con
 * getUserMedia y graba con MediaRecorder. Las llaves nunca llegan al navegador.
 *
 * TODO(voz): conectar la voz a texto en vivo de ElevenLabs con `credencial.token`
 * (token de un solo uso `realtime_scribe`, ver docs/decisiones.md): abrir el WebSocket de
 * Scribe en tiempo real, enviar los fragmentos de `MediaRecorder.ondataavailable` y armar
 * el texto con las transcripciones parciales y finales. El texto a voz de Sofía y del
 * ciudadano pasa por el servidor (`TextToSpeech`). Mientras tanto, con una credencial real
 * `terminar()` lanza `sin_transcripcion` y la pantalla sigue por chat.
 */
export function crearVozReal(api: Pick<ApiClient, 'voiceSession'>, opciones: VozOpciones): VozCliente {
  let credencial: VoiceSessionResponse | null = null;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let partes: Blob[] = [];
  // Con credencial simulada (API sin llave de ElevenLabs) los turnos se simulan.
  const simulada = crearVozSimulada(opciones);

  const soltar = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    recorder = null;
  };

  return {
    tipo: 'real',
    async escuchar() {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new VozNoDisponible('sin_soporte', 'El navegador no permite grabar audio');
      }
      if (!credencial || Date.parse(credencial.expiraEn) <= Date.now()) {
        try {
          credencial = await api.voiceSession({ proposito: opciones.proposito, ...(opciones.refId ? { refId: opciones.refId } : {}) });
        } catch {
          throw new VozNoDisponible('sin_credencial', 'La API no entregó la credencial de voz');
        }
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) {
        const name = (e as { name?: string }).name;
        throw new VozNoDisponible(name === 'NotAllowedError' || name === 'SecurityError' ? 'permiso_negado' : 'sin_soporte', 'No se pudo abrir el micrófono');
      }
      partes = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) partes.push(ev.data);
      };
      recorder.start(250);
      if (credencial.simulada) await simulada.escuchar();
    },
    async terminar() {
      const rec = recorder;
      if (!rec) throw new VozNoDisponible('error', 'No estaba escuchando');
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        rec.stop();
      });
      soltar();
      if (credencial?.simulada) return simulada.terminar();
      // TODO(voz): enviar `partes` (o el stream en vivo) a Scribe con `credencial.token`.
      void partes;
      throw new VozNoDisponible('sin_transcripcion', 'La voz a texto en vivo aún no está conectada');
    },
    cancelar() {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      soltar();
      simulada.cancelar();
    },
    cerrar() {
      this.cancelar();
      credencial = null;
    },
  };
}
