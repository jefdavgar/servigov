import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, apiMode } from '../api';
import { crearVozReal } from './real';
import { crearVozSimulada } from './simulada';
import { esCancelacion, vozMotivo, type CrearVoz, type VozCliente, type VozMotivo, type VozOpciones } from './types';

export * from './types';
export { crearVozSimulada } from './simulada';
export { crearVozReal } from './real';
export * from './reproductor';

/** Con el cliente simulado la voz también es simulada; con la API real, voz real. */
export const crearVozPorDefecto: CrearVoz = (o) => (apiMode === 'http' ? crearVozReal(api, o) : crearVozSimulada(o));

const VozContext = createContext<CrearVoz>(crearVozPorDefecto);

/** Cambia la fábrica de voz (pruebas: micrófono negado). */
const unir = (...partes: string[]) => partes.join(' ').replace(/\s+/g, ' ').trim();

export function VozProvider({ crear, children }: { crear: CrearVoz; children: ReactNode }) {
  return <VozContext.Provider value={crear}>{children}</VozContext.Provider>;
}

export type PttEstado = 'lista' | 'conectando' | 'escuchando' | 'procesando';

/** Espera antes de reabrir el micrófono (evita abrir y cerrar si el personaje empieza a hablar). */
const REABRIR_MS = 350;

/**
 * Pulsar para hablar: `alternar()` empieza a escuchar y, la segunda vez, transcribe y llama a
 * `onTexto` (el turno normal). Mientras escucha, `parcial` trae lo que se va entendiendo.
 * Si la voz no está disponible, o falla a mitad, llama a `onFallo` (la pantalla pasa a chat).
 *
 * Con `manosLibres` y voz real es una llamada sin botones: el micrófono se abre solo, el turno
 * se envía cuando la persona deja de hablar y se pausa mientras `pausado` (habla el personaje o
 * se envía el turno), para que no se oiga a sí mismo. `alternar()` queda como «enviar ya».
 */
export function usePulsarParaHablar(
  opciones: VozOpciones,
  { onTexto, onFallo, pausado = false }: { onTexto: (texto: string) => void | Promise<void>; onFallo: (motivo: VozMotivo) => void; pausado?: boolean },
) {
  const crear = useContext(VozContext);
  const cliente = useRef<VozCliente | null>(null);
  const [tipo, setTipo] = useState<VozCliente['tipo'] | null>(null);
  const [estado, setEstado] = useState<PttEstado>('lista');
  const [parcial, setParcial] = useState('');
  const [nivel, setNivel] = useState(0);
  const [micApagado, setMicApagado] = useState(false);
  // Cada escucha tiene su número: lo que responda una escucha vieja (cancelada) se ignora.
  const gen = useRef(0);
  const alFallar = useRef(onFallo);
  alFallar.current = onFallo;
  const alTexto = useRef(onTexto);
  alTexto.current = onTexto;
  const key = `${opciones.proposito}:${opciones.refId ?? ''}`;
  // Lo dicho antes de silenciar el micrófono: se muestra y se suma al turno al reactivarlo.
  const retenido = useRef('');
  const parcialRef = useRef('');
  // Cerrando el pedazo dicho antes de silenciar: no es un turno, no se muestra «Pensando…».
  const silenciando = useRef(false);
  const mostrar = useCallback((texto: string) => {
    parcialRef.current = unir(retenido.current, texto);
    setParcial(parcialRef.current);
  }, []);
  /** Entrega el turno con lo retenido delante y lo vacía. */
  const entregar = useCallback((texto: string) => {
    const todo = unir(retenido.current, texto);
    retenido.current = '';
    return alTexto.current(todo);
  }, []);
  const soltarRetenido = useCallback(() => {
    retenido.current = '';
  }, []);

  const reposo = useCallback(() => {
    setEstado('lista');
    mostrar('');
    setNivel(0);
  }, [mostrar]);

  useEffect(() => {
    const c = crear({
      ...opciones,
      onParcial: mostrar,
      onNivel: setNivel,
      onProcesando: () => {
        if (!silenciando.current) setEstado('procesando');
      },
      onTurnoSolo: (texto) => {
        gen.current += 1;
        const envio = entregar(texto);
        reposo();
        void envio;
      },
      onFallo: (motivo) => {
        gen.current += 1;
        cliente.current?.cancelar();
        soltarRetenido();
        reposo();
        alFallar.current(motivo);
      },
    });
    cliente.current = c;
    setTipo(c.tipo);
    return () => {
      gen.current += 1;
      c.cerrar();
      cliente.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crear, key]);

  const manosLibres = !!opciones.manosLibres && tipo === 'real';

  const empezar = useCallback(async () => {
    const c = cliente.current;
    if (!c) return;
    const mia = ++gen.current;
    mostrar('');
    setEstado('conectando');
    try {
      await c.escuchar();
      if (gen.current === mia) setEstado('escuchando');
    } catch (e) {
      if (gen.current !== mia || esCancelacion(e)) return;
      c.cancelar();
      reposo();
      alFallar.current(vozMotivo(e));
    }
  }, [reposo, mostrar]);

  // Llamada sin botones: con el micrófono libre y nadie hablando, se abre solo.
  useEffect(() => {
    if (!manosLibres || pausado || micApagado || estado !== 'lista') return;
    const t = setTimeout(() => void empezar(), REABRIR_MS);
    return () => clearTimeout(t);
  }, [manosLibres, pausado, micApagado, estado, empezar]);

  // Mientras habla el personaje o se envía el turno, el micrófono se pausa (sin eco).
  useEffect(() => {
    if (!manosLibres || !pausado || (estado !== 'conectando' && estado !== 'escuchando')) return;
    gen.current += 1;
    cliente.current?.cancelar();
    reposo();
  }, [manosLibres, pausado, estado, reposo]);

  const alternar = useCallback(async () => {
    const c = cliente.current;
    if (!c || estado === 'procesando' || estado === 'conectando') return;
    if (estado === 'lista' && micApagado) {
      // Micrófono en silencio con algo dicho: el botón grande envía lo retenido.
      if (!retenido.current) return;
      gen.current += 1;
      const envio = entregar('');
      reposo();
      await envio;
      return;
    }
    if (estado === 'lista') {
      if (manosLibres) return void empezar();
      try {
        const mia = ++gen.current;
        mostrar('');
        await c.escuchar();
        if (gen.current === mia) setEstado('escuchando');
      } catch (e) {
        if (esCancelacion(e)) return;
        c.cancelar();
        reposo();
        onFallo(vozMotivo(e));
      }
      return;
    }
    const mia = ++gen.current;
    try {
      setEstado('procesando');
      const { texto } = await c.terminar();
      if (gen.current !== mia) return;
      const envio = entregar(texto);
      reposo();
      await envio;
    } catch (e) {
      if (gen.current !== mia || esCancelacion(e)) return;
      c.cancelar();
      reposo();
      onFallo(vozMotivo(e));
    }
  }, [estado, manosLibres, micApagado, empezar, reposo, entregar, mostrar, onFallo]);

  const cancelar = useCallback(() => {
    gen.current += 1;
    cliente.current?.cancelar();
    soltarRetenido();
    reposo();
  }, [reposo, soltarRetenido]);

  /**
   * Silencia el micrófono propio (la llamada sigue; no escucha hasta volver a activarlo). Lo que
   * ya se dijo no se pierde: se cierra ese pedazo, queda a la vista y se suma a lo que diga al
   * reactivarlo (o se envía con el botón grande).
   */
  const alternarMic = useCallback(async () => {
    if (micApagado) {
      setMicApagado(false);
      return;
    }
    setMicApagado(true);
    const c = cliente.current;
    const mia = ++gen.current;
    const visto = parcialRef.current;
    if (!c || estado !== 'escuchando' || visto === retenido.current) {
      c?.cancelar();
      reposo();
      return;
    }
    setNivel(0);
    silenciando.current = true;
    try {
      const { texto } = await c.terminar();
      if (gen.current !== mia) return;
      retenido.current = unir(retenido.current, texto);
    } catch {
      if (gen.current !== mia) return;
      // Sin texto final: sirve lo que ya se veía en pantalla.
      retenido.current = visto;
      c.cancelar();
    } finally {
      silenciando.current = false;
    }
    reposo();
  }, [micApagado, estado, reposo]);

  return { estado, parcial, nivel, manosLibres, micApagado, alternar, cancelar, alternarMic };
}
