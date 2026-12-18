import { uuidParam } from '@bh/contracts/common';
import {
  AnafDiffResponse,
  Client,
  ClientConflictResponse,
  ClientListQuery,
  ClientListResponse,
  CreateClientRequest,
  PatchClientRequest,
} from '@bh/contracts/clients';
import { ErrorResponse } from '@bh/contracts/errors';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { requireCtx } from '../../platform/auth/context';
import { anafDiff, archiveClient, createClient, getClient, listClients, patchClient, restoreClient } from './service';

/** Clients module routes (BASE-03), registered inside the protected /v1 scope. There is no DELETE: clients are archived. */
const routes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/clients',
    { schema: { querystring: ClientListQuery, response: { 200: ClientListResponse, 400: ErrorResponse } } },
    async (req) => ({ items: await listClients(app.deps, requireCtx(req), req.query) }),
  );

  typed.post(
    '/clients',
    {
      schema: {
        body: CreateClientRequest,
        response: { 201: Client, 400: ErrorResponse, 409: ClientConflictResponse },
      },
    },
    async (req, reply) => {
      const created = await createClient(app.deps, requireCtx(req), req.body, req.id, app.log);
      return reply.code(201).send(created);
    },
  );

  typed.get(
    '/clients/:id',
    { schema: { params: uuidParam, response: { 200: Client, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => getClient(app.deps, requireCtx(req), req.params.id),
  );

  typed.patch(
    '/clients/:id',
    {
      schema: {
        params: uuidParam,
        body: PatchClientRequest,
        response: { 200: Client, 400: ErrorResponse, 404: ErrorResponse, 409: ClientConflictResponse },
      },
    },
    async (req) => patchClient(app.deps, requireCtx(req), req.params.id, req.body, req.id, app.log),
  );

  typed.post(
    '/clients/:id/archive',
    { schema: { params: uuidParam, response: { 200: Client, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => archiveClient(app.deps, requireCtx(req), req.params.id, req.id),
  );

  typed.post(
    '/clients/:id/restore',
    { schema: { params: uuidParam, response: { 200: Client, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => restoreClient(app.deps, requireCtx(req), req.params.id, req.id),
  );

  // Read-only: it writes nothing. The owner applies chosen fields through PATCH (D-02).
  typed.post(
    '/clients/:id/anaf-diff',
    { schema: { params: uuidParam, response: { 200: AnafDiffResponse, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => anafDiff(app.deps, requireCtx(req), req.params.id, app.log),
  );
};

export default routes;
