import { z } from 'zod';

/** Query of GET /v1/anaf/company-lookup. The server normalises and validates the CUI itself. */
export const AnafLookupQuery = z.object({
  cui: z.string().trim().min(1).max(20),
});
export type AnafLookupQuery = z.infer<typeof AnafLookupQuery>;

/** Normalised client proposal built from the ANAF response. A proposal only: the lookup stores nothing. */
export const AnafCompanyProposal = z.object({
  cui: z.string(),
  name: z.string(),
  registrationNumber: z.string().nullable(),
  caenCode: z.string().nullable(),
  vatPayer: z.boolean(),
  vatOnCollection: z.boolean(),
  splitVat: z.boolean(),
  inactive: z.boolean(),
  eFacturaRegistered: z.boolean(),
  registrationStatus: z.string().nullable(),
  address: z.object({
    country: z.literal('RO'),
    countyCode: z.string().nullable(),
    sector: z.number().int().min(1).max(6).nullable(),
    city: z.string().nullable(),
    street: z.string().nullable(),
    streetNumber: z.string().nullable(),
    addressDetails: z.string().nullable(),
    postalCode: z.string().nullable(),
  }),
});
export type AnafCompanyProposal = z.infer<typeof AnafCompanyProposal>;

/**
 * `found` carries the proposal; every other status (not_found, invalid_input, unavailable) has none and
 * tells the owner to fill the client in manually (D-03). The response never contains raw ANAF data.
 */
export const AnafLookupResponse = z.object({
  status: z.enum(['found', 'not_found', 'invalid_input', 'unavailable']),
  company: AnafCompanyProposal.optional(),
  warnings: z.array(z.string()),
});
export type AnafLookupResponse = z.infer<typeof AnafLookupResponse>;
