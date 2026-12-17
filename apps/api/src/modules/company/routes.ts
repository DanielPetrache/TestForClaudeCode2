import { ErrorResponse } from '@bh/contracts/errors';
import { CompanyProfile } from '@bh/contracts/company';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { requireCtx } from '../../platform/auth/context';
import { getCompany, putCompany, PutCompanyBody } from './profile-service';

/** Company module routes, registered inside the protected /v1 scope (authPlugin already ran). */
const routes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get('/company', { schema: { response: { 200: CompanyProfile, 404: ErrorResponse } } }, async (req) => {
    return getCompany(app.deps.db, requireCtx(req));
  });

  typed.put(
    '/company',
    { schema: { body: PutCompanyBody, response: { 200: CompanyProfile, 400: ErrorResponse, 404: ErrorResponse } } },
    async (req) => {
      const { db, now } = app.deps;
      return putCompany(db, requireCtx(req), req.body, now(), req.id);
    },
  );
};

export default routes;
