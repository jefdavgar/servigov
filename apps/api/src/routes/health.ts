import type { FastifyInstance } from 'fastify';
import { endpoints, type HealthResponse } from '@servigov/contracts';

export const VERSION = '0.0.0';

export async function healthRoutes(app: FastifyInstance) {
  app.get(endpoints.health.path, async (): Promise<HealthResponse> => ({ ok: true, version: VERSION }));
}
