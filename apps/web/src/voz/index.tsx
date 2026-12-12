import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, apiMode } from '../api';
import { crearVozReal } from './real';
import { crearVozSimulada } from './simulada';
import { vozMotivo, type CrearVoz, type VozCliente, type VozMotivo, type VozOpciones } from './types';

export * from './types';
export { crearVozSimulada } from './simulada';
export { crearVozReal } from './real';
export * from './reproductor';

/** Con el cliente simulado la voz también es simulada; con la API real, voz real. */
export const crearVozPorDefecto: CrearVoz = (o) => (apiMode === 'http' ? crearVozReal(api, o) : crearVozSimulada(o));

const VozContext = createContext<CrearVoz>(crearVozPorDefecto);

/** Cambia la fábrica de voz (pruebas: micrófono negado). */
export function VozProvider({ crear, children }: { crear: CrearVoz; children: ReactNode }) {
  return <VozContext.Provider value={crear}>{children}</VozContext.Provider>;
}

export type PttEstado = 'lista' | 'escuchando' | 'procesando';

/**
 * Pulsar para hablar: `alternar()` empieza a escuchar y, la segunda vez, transcribe y llama a
 * `onTexto` (el turno normal). Mientras escucha, `parcial` trae lo que se va entendiendo.
 * Si la voz no está disponible, o falla a mitad, llama a `onFallo` (la pantalla pasa a chat).
 */
export function usePulsarParaHablar(
  opciones: VozOpciones,
  { onTexto, onFallo }: { onTexto: (texto: string) => void | Promise<void>; onFallo: (motivo: VozMotivo) => void },
) {
  const crear = useContext(VozContext);
  const cliente = useRef<VozCliente | null>(null);
  const [estado, setEstado] = useState<PttEstado>('lista');
  const [parcial, setParcial] = useState('');
  const alFallar = useRef(onFallo);
  alFallar.current = onFallo;
  const key = `${opciones.proposito}:${opciones.refId ?? ''}`;

  useEffect(() => {
    cliente.current = crear({
      ...opciones,
      onParcial: setParcial,
      onFallo: (motivo) => {
        cliente.current?.cancelar();
        setEstado('lista');
        setParcial('');
        alFallar.current(motivo);
      },
    });
    return () => {
      cliente.current?.cerrar();
      cliente.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crear, key]);

  const alternar = useCallback(async () => {
    const c = cliente.current;
    if (!c || estado === 'procesando') return;
    try {
      if (estado === 'lista') {
        setParcial('');
        await c.escuchar();
        setEstado('escuchando');
        return;
      }
      setEstado('procesando');
      const { texto } = await c.terminar();
      setEstado('lista');
      setParcial('');
      await onTexto(texto);
    } catch (e) {
      c.cancelar();
      setEstado('lista');
      setParcial('');
      onFallo(vozMotivo(e));
    }
  }, [estado, onTexto, onFallo]);

  const cancelar = useCallback(() => {
    cliente.current?.cancelar();
    setEstado('lista');
    setParcial('');
  }, []);

  return { estado, parcial, alternar, cancelar };
}
