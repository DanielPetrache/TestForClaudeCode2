import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { ErrorResponse } from '@bh/contracts/errors';
import type { ErrorCode } from '@bh/contracts/errors';
import { HealthResponse, ReadyResponse } from '@bh/contracts/health';
import { todayBucharest } from '@bh/fiscal/dates';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { protectedIdentityRoutes, publicIdentityRoutes } from './modules/identity/routes';
import { authPlugin } from './platform/auth/plugin';
import type { AppDeps } from './platform/deps';
import { AppError } from './platform/http/errors';

const REDACT_PATHS = [
  'req.headers.authorization',
  'req.body.password',
  'req.body.refreshToken',
  'req.body.cnp',
  '*.password',
  '*.refreshToken',
  '*.accessToken',
  '*.cnp',
];

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    logger: {
      level: config.logLevel,
      redact: REDACT_PATHS,
      ...(deps.logStream ? { stream: deps.logStream } : {}),
    },
    trustProxy: config.trustProxy,
    bodyLimit: 102400,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet);
  await app.register(cors, { origin: config.corsOrigins.length > 0 ? config.corsOrigins : false });
  await app.register(swagger, {
    openapi: { info: { title: 'BusinessHelper API', version: '1' } },
    transform: jsonSchemaTransform,
  });

  app.decorate('deps', deps);

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({
        error: err.code,
        message: err.message,
        ...(err.code === 'validation_error' && err.details !== undefined ? { issues: err.details } : {}),
        ...(err.code !== 'validation_error' && err.details !== undefined ? { details: err.details } : {}),
      });
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send({ error: 'validation_error', message: 'Request validation failed', issues: err.validation });
    }
    const failure = err as { statusCode?: unknown; message?: unknown };
    const status = typeof failure.statusCode === 'number' ? failure.statusCode : 500;
    if (status >= 400 && status < 500) {
      const code: ErrorCode = status === 429 ? 'rate_limited' : status === 401 ? 'unauthorized' : 'validation_error';
      return reply.code(status).send({ error: code, message: typeof failure.message === 'string' ? failure.message : 'Bad request' });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'internal_error', message: 'Internal server error' });
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found', message: 'Route not found' }));

  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get('/health', { schema: { response: { 200: HealthResponse } } }, async () => ({
    status: 'ok' as const,
    today: todayBucharest(deps.now()),
  }));

  typed.get(
    '/ready',
    { schema: { response: { 200: ReadyResponse, 503: ErrorResponse } } },
    async (req, reply) => {
      try {
        await deps.db.execute(sql`select 1`);
        const result = await deps.db.execute<{ n: number }>(
          sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
        );
        const migrations = result.rows[0]?.n ?? 0;
        return { status: 'ready' as const, migrations };
      } catch (err) {
        req.log.error({ err }, 'readiness check failed');
        return reply.code(503).send({ error: 'not_ready' as const, message: 'Database not ready' });
      }
    },
  );

  // Rate limits are opted into per route (login); nothing is limited globally.
  await app.register(rateLimit, { global: false });

  // Public identity routes: POST /v1/auth/login.
  await app.register(publicIdentityRoutes, { prefix: '/v1' });

  // Protected scope: authPlugin first (onRequest JWT + membership check), then every module.
  await app.register(
    async (scope) => {
      await scope.register(authPlugin);
      await scope.register(protectedIdentityRoutes);
    },
    { prefix: '/v1' },
  );

  return app;
}
