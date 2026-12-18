import { uuidParam } from '@bh/contracts/common';
import { CreateServiceRequest, PatchServiceRequest, Service, ServiceListQuery } from '@bh/contracts/catalog';
import { ErrorResponse } from '@bh/contracts/errors';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireCtx } from '../../platform/auth/context';
import { archiveService, createService, getService, listServices, patchService, restoreService } from './service';

/** Catalog module routes (BASE-04), registered inside the protected /v1 scope. There is no DELETE: services are archived. */
const routes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/services',
    { schema: { querystring: ServiceListQuery, response: { 200: z.array(Service), 400: ErrorResponse } } },
    async (req) => listServices(app.deps.db, requireCtx(req), req.query.includeArchived, app.deps.now()),
  );

  typed.post(
    '/services',
    { schema: { body: CreateServiceRequest, response: { 201: Service, 400: ErrorResponse, 409: ErrorResponse } } },
    async (req, reply) => {
      const created = await createService(app.deps.db, requireCtx(req), req.body, app.deps.now(), req.id);
      return reply.code(201).send(created);
    },
  );

  typed.get(
    '/services/:id',
    { schema: { params: uuidParam, response: { 200: Service, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => getService(app.deps.db, requireCtx(req), req.params.id, app.deps.now()),
  );

  typed.patch(
    '/services/:id',
    {
      schema: {
        params: uuidParam,
        body: PatchServiceRequest,
        response: { 200: Service, 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req) => patchService(app.deps.db, requireCtx(req), req.params.id, req.body, app.deps.now(), req.id),
  );

  typed.post(
    '/services/:id/archive',
    { schema: { params: uuidParam, response: { 200: Service, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => archiveService(app.deps.db, requireCtx(req), req.params.id, app.deps.now(), req.id),
  );

  typed.post(
    '/services/:id/restore',
    { schema: { params: uuidParam, response: { 200: Service, 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } } },
    async (req) => restoreService(app.deps.db, requireCtx(req), req.params.id, app.deps.now(), req.id),
  );
};

export default routes;
