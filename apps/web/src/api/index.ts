import type { ApiClient } from '@servigov/contracts';
import { createHttpClient } from './http';
import { createMockClient } from './mock';

/** `VITE_API_MODE=mock` (por defecto) o `http`. */
export const apiMode: 'mock' | 'http' = import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock';

/** En desarrollo el mock demora un poco para ver los estados de carga; en pruebas responde al instante. */
const mockLatency = import.meta.env.DEV && import.meta.env.MODE !== 'test' ? 350 : 0;

export const api: ApiClient =
  apiMode === 'http' ? createHttpClient(import.meta.env.VITE_API_BASE ?? '') : createMockClient({ latency: mockLatency });

export { createHttpClient, createMockClient };
