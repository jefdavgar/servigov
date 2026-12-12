import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@servigov/contracts';

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

/** Carga datos de la API al montar (y al cambiar `deps`). */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [tick, setTick] = useState(0);
  const run = useCallback(fn, deps);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    run().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (e: unknown) =>
        alive &&
        setState({
          data: null,
          error: e instanceof ApiError ? e : new ApiError(0, 'error_red', 'No pudimos conectar. Revisa tu conexión.'),
          loading: false,
        }),
    );
    return () => {
      alive = false;
    };
  }, [run, tick]);

  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Texto humano para los códigos estables de la API; el resto usa el mensaje que trae. */
const ERROR_TEXT: Record<string, (e: ApiError) => string> = {
  codigo_incorrecto: (e) => {
    const left = (e.details as { intentosRestantes?: number } | undefined)?.intentosRestantes;
    return typeof left === 'number'
      ? `El código no coincide. Te ${left === 1 ? 'queda 1 intento' : `quedan ${left} intentos`}.`
      : 'El código no coincide. Revísalo o pide uno nuevo.';
  },
  codigo_vencido: () => 'El código venció. Pide uno nuevo.',
  codigo_usado: () => 'Ese código ya se usó. Pide uno nuevo.',
  demasiados_intentos: () => 'Hiciste demasiados intentos. Pide un código nuevo.',
  sin_sesion: () => 'Tu sesión terminó. Vuelve a entrar con el código de tu correo.',
  sin_permiso: () => 'Tu rol no tiene acceso a esta parte.',
  otra_entidad: () => 'Solo una mentora de la entidad de esta persona puede revisarla.',
  transicion_invalida: () => 'Esta práctica cambió de estado. Recarga para ver cómo quedó.',
  sin_propuesta: () => 'La IA no propuso nota: puntúa los cuatro criterios para validar.',
  ajuste_incompleto: () => 'Sin propuesta de la IA hay que puntuar los cuatro criterios.',
  ajuste_sin_motivo: () => 'Escribe el motivo del ajuste.',
  ajuste_sin_puntajes: () => 'Cambia al menos un puntaje o confirma la propuesta.',
  evaluador_no_disponible: () => 'No pudimos evaluar ahora. Tu práctica sigue abierta: inténtalo de nuevo en un momento.',
  practica_vacia: () => 'Responde al menos una vez antes de terminar.',
  intento_cerrado: () => 'Esta práctica ya terminó.',
  correo_existente: () => 'Ya existe una persona con ese correo.',
  datos_invalidos: () => 'Revisa los datos: hay algo que no está bien escrito.',
  error_red: () => 'No pudimos conectar. Revisa tu conexión.',
  error_interno: () => 'Algo falló de nuestro lado. Intenta de nuevo.',
  analitica_no_disponible: () => 'El tablero no está disponible ahora. Inténtalo en un momento; el resto de la app sigue funcionando.',
  caso_existente: () => 'Ya hay un caso de ese trámite. Búscalo en la lista.',
  caso_ya_aprobado: () => 'Ese caso ya estaba aprobado.',
  fuente_no_disponible: () => 'No pudimos consultar los trámites ahora. Intenta de nuevo en un momento.',
  sin_obligatorias: () => 'Marca al menos una unidad como obligatoria: sin ella no hay certificado.',
  unidades_incompletas: () => 'Faltan unidades de la ruta. Recarga la página para ver todas y guarda de nuevo.',
  unidad_ajena: () => 'Hay una unidad que no es de esta ruta. Recarga la página y guarda de nuevo.',
  unidades_repetidas: () => 'Una unidad quedó repetida. Recarga la página y guarda de nuevo.',
  ruta_no_encontrada: () => 'No encontramos esa ruta en tu entidad.',
};

/** La API aún no tiene ese endpoint (404 `no_encontrado`, 405) o el mock no lo simula (501). */
export const isMissingEndpoint = (e: unknown): boolean =>
  e instanceof ApiError && (e.code === 'no_encontrado' || e.status === 405 || e.code === 'mock_pendiente');

/** Mensaje para mostrar de cualquier error. */
/** Sin respuesta del servidor (caído, sin red o respuesta rara): nunca se muestra el texto técnico («Bad Gateway»). */
const SIN_CONEXION = 'No pudimos conectar. Revisa tu internet e intenta de nuevo.';
export const errorText = (e: unknown) => {
  if (!(e instanceof ApiError)) return 'Algo salió mal. Intenta de nuevo.';
  const propio = ERROR_TEXT[e.code]?.(e);
  if (propio) return propio;
  if (e.code === 'http_error' || e.code === 'respuesta_invalida' || e.status === 0) return SIN_CONEXION;
  return e.message;
};
