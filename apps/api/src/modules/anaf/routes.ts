import { AnafLookupQuery, AnafLookupResponse } from '@bh/contracts/anaf';
import { ErrorResponse } from '@bh/contracts/errors';
import { isValidCui, normalizeCui } from '@bh/fiscal/cui';
import { todayBucharest } from '@bh/fiscal/dates';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { requireCtx } from '../../platform/auth/context';
import { badRequest } from '../../platform/http/errors';
import { getAnafLookup } from './index';

/** ANAF public company lookup (BASE-03, D-01). Read-only: it proposes a client and writes nothing. */
const routes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/anaf/company-lookup',
    {
      schema: {
        querystring: AnafLookupQuery,
        response: { 200: AnafLookupResponse, 400: ErrorResponse, 401: ErrorResponse, 429: ErrorResponse },
      },
      config: {
        // 30 lookups per minute per user (T-1-28). preHandler, so the key can use the context the
        // auth hook set; the unauthenticated case never reaches here (authPlugin answers 401 first).
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
          hook: 'preHandler',
          keyGenerator: (req) => req.ctx?.userId ?? req.ip,
        },
      },
    },
    async (req) => {
      requireCtx(req);

      // Nothing that is not a check-digit-valid 2-10 digit CUI may leave the API: a 13-digit CNP,
      // an individual's or a foreign client's identifier is refused here, before the port (T-1-29).
      const cui = normalizeCui(req.query.cui);
      if (cui === null || !isValidCui(cui)) {
        throw badRequest('cui is not a valid Romanian company identifier', [
          { path: ['cui'], message: 'Expected a CUI of 2-10 digits with a valid check digit' },
        ]);
      }

      // The port is called outside any database transaction (nothing is opened here at all).
      const result = await getAnafLookup(app.deps, app.log).lookup(cui, todayBucharest(app.deps.now()));

      switch (result.status) {
        case 'found':
          // raw (kept server-side for plan 01-08) and checkedAt are deliberately not returned.
          return { status: 'found' as const, company: result.company, warnings: result.warnings };
        case 'not_found':
          return { status: 'not_found' as const, warnings: [] };
        case 'invalid_input':
          return { status: 'invalid_input' as const, warnings: [] };
        case 'unavailable':
          // The owner fills the client in manually (D-03); the reason stays in the server log.
          return { status: 'unavailable' as const, warnings: [] };
      }
    },
  );
};

export default routes;
