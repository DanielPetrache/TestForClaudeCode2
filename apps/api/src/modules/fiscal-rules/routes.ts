import { VatRatesQuery, VatRatesResponse } from '@bh/contracts/fiscal-rules';
import { ErrorResponse } from '@bh/contracts/errors';
import { todayBucharest } from '@bh/fiscal/dates';
import { vatRateOn } from '@bh/fiscal/vat-resolve';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { requireCtx } from '../../platform/auth/context';
import { loadVatRates } from './repo';

/** Fiscal rules module: dated reference data, readable by the owner. */
const routes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get(
    '/fiscal/vat-rates',
    { schema: { querystring: VatRatesQuery, response: { 200: VatRatesResponse, 400: ErrorResponse } } },
    async (req) => {
      requireCtx(req);
      const { db, now } = app.deps;
      const date = req.query.date ?? todayBucharest(now());
      const rows = await loadVatRates(db);
      return {
        date,
        standard: vatRateOn(rows, 'standard', date),
        reduced: vatRateOn(rows, 'reduced', date),
        zero: vatRateOn(rows, 'zero', date) ?? '0.00',
        exempt: vatRateOn(rows, 'exempt', date) ?? '0.00',
      };
    },
  );
};

export default routes;
