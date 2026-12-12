import { defineConfig } from 'drizzle-kit';

// Solo para generar migraciones (`corepack pnpm --filter @servigov/db db:generate`).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
});
