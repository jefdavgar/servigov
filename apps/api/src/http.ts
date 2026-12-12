import type { FastifyError, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ApiErrorBody } from '@servigov/contracts';
import { IllegalTransitionError } from './domain/attempt';
import { ReviewRuleError } from './domain/review';

/** Error con código estable para el front (`{ error: { code, message, details? } }`). */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Valida una entrada con el esquema del contrato; 400 `datos_invalidos` si no cumple. */
export function parseInput<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    throw new HttpError(400, 'datos_invalidos', 'Revisa los datos enviados', z.flattenError(r.error));
  }
  return r.data;
}

export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((err: FastifyError | HttpError | IllegalTransitionError | ReviewRuleError, req, reply) => {
    if (err instanceof HttpError) {
      const body: ApiErrorBody = { error: { code: err.code, message: err.message, details: err.details } };
      return reply.code(err.status).send(body);
    }
    if (err instanceof ReviewRuleError) {
      const body: ApiErrorBody = { error: { code: err.code, message: err.message } };
      return reply.code(400).send(body);
    }
    if (err instanceof IllegalTransitionError) {
      const body: ApiErrorBody = { error: { code: 'transicion_invalida', message: err.message, details: { desde: err.from, hacia: err.to } } };
      return reply.code(409).send(body);
    }
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status >= 500) req.log.error(err);
    const body: ApiErrorBody = {
      error: { code: status >= 500 ? 'error_interno' : 'peticion_invalida', message: status >= 500 ? 'Algo falló' : err.message },
    };
    return reply.code(status).send(body);
  });
}
