import type { ApiClient } from '@servigov/contracts';
import { createHttpClient } from './http';
import { createMockClient } from './mock';

/** `VITE_API_MODE=mock` (por defecto) o `http`. */
export const apiMode: 'mock' | 'http' = import.meta.env.VITE_API_MODE === 'http' ? 'http' : 'mock';

export const api: ApiClient =
  apiMode === 'http' ? createHttpClient(import.meta.env.VITE_API_BASE ?? '') : createMockClient();

export { createHttpClient, createMockClient };
