/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `mock` (por defecto) o `http` (API real en /api, vía proxy en desarrollo). */
  readonly VITE_API_MODE?: 'mock' | 'http';
  /** Base de la API en modo http; vacío = mismo origen. */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
