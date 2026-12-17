import {
  BankAccount,
  BankAccountListQuery,
  CompanyProfile,
  CreateBankAccountRequest,
  CreateVatPeriodRequest,
  PatchBankAccountRequest,
  PatchVatPeriodRequest,
  VatPeriod,
  VatStatusQuery,
  VatStatusResponse,
} from '@bh/contracts/company';
import { uuidParam } from '@bh/contracts/common';
import { ErrorResponse } from '@bh/contracts/errors';
import { todayBucharest } from '@bh/fiscal/dates';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { requireCtx } from '../../platform/auth/context';
import {
  archiveBankAccount,
  createBankAccount,
  listBankAccounts,
  patchBankAccount,
} from './bank-accounts-service';
import { getCompany, putCompany, PutCompanyBody } from './profile-service';
import {
  createVatPeriod,
  deleteVatPeriod,
  listVatPeriods,
  patchVatPeriod,
  vatStatusOnDate,
} from './vat-periods-service';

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

  // --- VAT status periods (effective dating, guarded by fiscal_lock_date) -------------------------

  typed.get('/company/vat-periods', { schema: { response: { 200: z.array(VatPeriod) } } }, async (req) => {
    return listVatPeriods(app.deps.db, requireCtx(req));
  });

  typed.post(
    '/company/vat-periods',
    {
      schema: {
        body: CreateVatPeriodRequest,
        response: { 201: VatPeriod, 400: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req, reply) => {
      const created = await createVatPeriod(app.deps.db, requireCtx(req), req.body, req.id);
      return reply.code(201).send(created);
    },
  );

  typed.patch(
    '/company/vat-periods/:id',
    {
      schema: {
        params: uuidParam,
        body: PatchVatPeriodRequest,
        response: { 200: VatPeriod, 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req) => patchVatPeriod(app.deps.db, requireCtx(req), req.params.id, req.body, req.id),
  );

  typed.delete(
    '/company/vat-periods/:id',
    {
      schema: {
        params: uuidParam,
        response: { 204: z.null(), 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req, reply) => {
      await deleteVatPeriod(app.deps.db, requireCtx(req), req.params.id, req.id);
      return reply.code(204).send(null);
    },
  );

  typed.get(
    '/company/vat-status',
    {
      schema: {
        querystring: VatStatusQuery,
        response: { 200: VatStatusResponse, 400: ErrorResponse, 404: ErrorResponse },
      },
    },
    async (req) => {
      const date = req.query.date ?? todayBucharest(app.deps.now());
      return vatStatusOnDate(app.deps.db, requireCtx(req), date);
    },
  );

  // --- Bank accounts (archived, never deleted) ---------------------------------------------------

  typed.get(
    '/company/bank-accounts',
    { schema: { querystring: BankAccountListQuery, response: { 200: z.array(BankAccount), 400: ErrorResponse } } },
    async (req) => listBankAccounts(app.deps.db, requireCtx(req), req.query.includeArchived),
  );

  typed.post(
    '/company/bank-accounts',
    {
      schema: {
        body: CreateBankAccountRequest,
        response: { 201: BankAccount, 400: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req, reply) => {
      const { db, now } = app.deps;
      const created = await createBankAccount(db, requireCtx(req), req.body, now(), req.id);
      return reply.code(201).send(created);
    },
  );

  typed.patch(
    '/company/bank-accounts/:id',
    {
      schema: {
        params: uuidParam,
        body: PatchBankAccountRequest,
        response: { 200: BankAccount, 400: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse },
      },
    },
    async (req) => {
      const { db, now } = app.deps;
      return patchBankAccount(db, requireCtx(req), req.params.id, req.body, now(), req.id);
    },
  );

  typed.post(
    '/company/bank-accounts/:id/archive',
    { schema: { params: uuidParam, response: { 200: BankAccount, 404: ErrorResponse } } },
    async (req) => {
      const { db, now } = app.deps;
      return archiveBankAccount(db, requireCtx(req), req.params.id, now(), req.id);
    },
  );
};

export default routes;
