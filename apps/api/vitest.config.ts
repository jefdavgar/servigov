import { defineConfig } from 'vitest/config';

// Cada prueba levanta PGlite, migra y siembra: con la suite de db en paralelo, 5 s se quedan cortos.
export default defineConfig({ test: { testTimeout: 20_000, hookTimeout: 20_000 } });
