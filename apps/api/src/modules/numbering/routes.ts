import { uuidParam } from '@bh/contracts/common';
import { ErrorResponse } from '@bh/contracts/errors';
import {
  CreateSeriesRequest,
  NextNumberResponse,
  PatchSeriesRequest,
  Series,
  SeriesListQuery,
} from '@bh/contracts/numbering';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireCtx } from '../../platform/auth/context';
import { archiveSeries, createSeries, getSeries, listSeries, patchSeries, previewNextNumber } from './service';

/**
 * Numbering module routes (BASE-05), registered inside the protected /v1 scope. No route writes the
 * counter: numbers are taken only by allocateNumber inside the issuing transaction (Phase 2). There is
 * no DELETE, because the prefix of an issued number must stay reserved.
 */
const routes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/series',
    { schema: { querystring: SeriesListQuery, response: { 200: z.array(Series), 400: ErrorResponse } } },
    async (req) => listSeries(app.deps.db, requireCtx(req), req.query.includeArchived),
  );

  typed.post(
    '/series',
    { schema: { body: CreateSeriesRequest, response: { 201: Series, 400: ErrorResponse, 409: ErrorResponse } } },
    async (req, reply) => {
      const created = await createSeries(app.deps.db, requireCtx(req), req.body, app.deps.now(), req.id);
      return reply.code(201).send(created);
    },
  );

  typed.get(
    '/series/:id',
    { schema: { params: uuidParam, response: { 200: Series, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => getSeries(app.deps.db, requireCtx(req), req.params.id),
  );

  typed.patch(
    '/series/:id',
    {
      schema: {
        params: uuidParam,
        body: PatchSeriesRequest,
        response: { 200: Series, 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req) => patchSeries(app.deps.db, requireCtx(req), req.params.id, req.body, app.deps.now(), req.id),
  );

  // Read-only preview: it does not allocate anything.
  typed.get(
    '/series/:id/next',
    { schema: { params: uuidParam, response: { 200: NextNumberResponse, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => previewNextNumber(app.deps.db, requireCtx(req), req.params.id),
  );

  typed.post(
    '/series/:id/archive',
    { schema: { params: uuidParam, response: { 200: Series, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => archiveSeries(app.deps.db, requireCtx(req), req.params.id, app.deps.now(), req.id),
  );
};

export default routes;
