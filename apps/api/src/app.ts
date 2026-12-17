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
import anafRoutes from './modules/anaf/routes';
import catalogRoutes from './modules/catalog/routes';
import clientsRoutes from './modules/clients/routes';
import companyRoutes from './modules/company/routes';
import fiscalRulesRoutes from './modules/fiscal-rules/routes';
import { protectedIdentityRoutes, publicIdentityRoutes } from './modules/identity/routes';
import numberingRoutes from './modules/numbering/routes';
import { authPlugin } from './platform/auth/plugin';
import type { AppDeps } from './platform/deps';
import { AppError } from './platform/http/errors';

export interface RegisteredRoute {
  method: string;
  url: string;
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Every route registered on this app (collected by an onRoute hook); the route-auth test walks it. */
    registeredRoutes: RegisteredRoute[];
  }
}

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

  // Must be added before any route is registered: the owner-only route-auth test walks this list.
  const registeredRoutes: RegisteredRoute[] = [];
  app.decorate('registeredRoutes', registeredRoutes);
  app.addHook('onRoute', (route) => {
    for (const method of [route.method].flat()) registeredRoutes.push({ method, url: route.url });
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

  // The job runner (pg-boss) shuts down with the app. deps.jobs is read at close time because
  // main.ts creates the runner after the app (it logs through app.log) and assigns it to deps.
  app.addHook('onClose', async () => {
    await deps.jobs?.stop();
  });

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
      await scope.register(companyRoutes);
      await scope.register(fiscalRulesRoutes);
      await scope.register(anafRoutes);
      await scope.register(clientsRoutes);
      await scope.register(catalogRoutes);
      await scope.register(numberingRoutes);

      // The API document is for the owner only (RESEARCH Open Question 5).
      scope.get('/openapi.json', { schema: { hide: true } }, async () => app.swagger());
    },
    { prefix: '/v1' },
  );

  return app;
}
