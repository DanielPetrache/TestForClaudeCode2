import { z } from 'zod';
import { boundedText, countyCode, sector } from './common';
import { CompanyAddress } from './company';
import { ErrorResponse } from './errors';

// Three client types (ADR 0003): a Romanian company (CUI), an individual (optional CNP) and a
// foreign client. Identifier check digits (CUI) and the CNP format are verified by the API, which
// owns the @bh/fiscal validators; this package stays dependency-free (zod only).

export const ClientType = z.enum(['ro_company', 'individual', 'foreign']);
export type ClientType = z.infer<typeof ClientType>;

const isoCountry = z.string().regex(/^[A-Z]{2}$/, 'Expected an ISO 3166-1 alpha-2 country code');
const postalCodeAny = z.string().trim().min(1).max(20);
const emailInput = z.email().max(254);
const phoneInput = boundedText(1, 30);
const cnpInput = z.string().trim().regex(/^\d{13}$/, 'Expected 13 digits');

/** A non-Romanian address: free-form, no county or sector (strict, so either key is rejected). */
export const ForeignAddress = z.strictObject({
  country: isoCountry.refine((value) => value !== 'RO', { message: 'Use a Romanian address for country RO' }),
  city: boundedText(1, 100),
  street: boundedText(1, 200).optional(),
  streetNumber: boundedText(1, 20).optional(),
  addressDetails: boundedText(1, 300).optional(),
  postalCode: postalCodeAny.optional(),
});
export type ForeignAddress = z.infer<typeof ForeignAddress>;

/** Romanian addresses follow CompanyAddress (county, sector exactly for B); anything else is foreign. */
export const ClientAddress = z.union([CompanyAddress, ForeignAddress]);
export type ClientAddress = z.infer<typeof ClientAddress>;

export const CreateClientRequest = z.discriminatedUnion('clientType', [
  z.strictObject({
    clientType: z.literal('ro_company'),
    cui: z.string().trim().min(2).max(20),
    name: boundedText(1, 200),
    registrationNumber: boundedText(1, 50).optional(),
    vatPayer: z.boolean().nullable().optional(),
    address: CompanyAddress,
    email: emailInput.optional(),
    phone: phoneInput.optional(),
    /** Ask the server to verify the CUI at ANAF; only the server's own found result marks the client verified (D-03). */
    anafVerified: z.boolean().optional(),
  }),
  z.strictObject({
    clientType: z.literal('individual'),
    name: boundedText(1, 200),
    cnp: cnpInput.optional(),
    address: ClientAddress,
    email: emailInput.optional(),
    phone: phoneInput.optional(),
  }),
  z.strictObject({
    clientType: z.literal('foreign'),
    name: boundedText(1, 200),
    foreignTaxId: boundedText(1, 50).optional(),
    address: ForeignAddress,
    email: emailInput.optional(),
    phone: phoneInput.optional(),
  }),
]);
export type CreateClientRequest = z.infer<typeof CreateClientRequest>;

/**
 * Body of PATCH /v1/clients/:id: flat, every field optional, only the fields present change.
 * clientType is not editable. Whether a field fits the client's type, and the merged address
 * (county/sector rule), are checked by the API against the stored client; null clears a nullable field.
 */
export const PatchClientRequest = z
  .strictObject({
    name: boundedText(1, 200).optional(),
    cui: z.string().trim().min(2).max(20).optional(),
    cnp: cnpInput.nullable().optional(),
    registrationNumber: boundedText(1, 50).nullable().optional(),
    vatPayer: z.boolean().nullable().optional(),
    foreignTaxId: boundedText(1, 50).nullable().optional(),
    country: isoCountry.optional(),
    countyCode: countyCode.nullable().optional(),
    sector: sector.nullable().optional(),
    city: boundedText(1, 100).optional(),
    street: boundedText(1, 200).nullable().optional(),
    streetNumber: boundedText(1, 20).nullable().optional(),
    addressDetails: boundedText(1, 300).nullable().optional(),
    postalCode: postalCodeAny.nullable().optional(),
    email: emailInput.nullable().optional(),
    phone: phoneInput.nullable().optional(),
    /** true asks the server to (re)verify the stored or new CUI at ANAF; Romanian companies only. */
    anafVerified: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' });
export type PatchClientRequest = z.infer<typeof PatchClientRequest>;

/** Why a client needs the owner's attention; computed by the server, never stored. */
export const ClientWarning = z.enum(['not_verified_at_anaf', 'anaf_inactive', 'differs_from_anaf']);
export type ClientWarning = z.infer<typeof ClientWarning>;

export const ClientAddressResponse = z.object({
  country: z.string(),
  countyCode: z.string().nullable(),
  sector: z.number().int().nullable(),
  city: z.string(),
  street: z.string().nullable(),
  streetNumber: z.string().nullable(),
  addressDetails: z.string().nullable(),
  postalCode: z.string().nullable(),
});
export type ClientAddressResponse = z.infer<typeof ClientAddressResponse>;

/** A client as returned by the API. The CNP never appears: only hasCnp and a last-four mask. */
export const Client = z.object({
  id: z.uuid(),
  clientType: ClientType,
  name: z.string(),
  cui: z.string().nullable(),
  hasCnp: z.boolean(),
  cnpMasked: z.string().nullable(),
  vatPayer: z.boolean().nullable(),
  vatPayerCheckedAt: z.iso.datetime().nullable(),
  registrationNumber: z.string().nullable(),
  address: ClientAddressResponse,
  foreignTaxId: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  anafVerifiedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  warnings: z.array(ClientWarning),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Client = z.infer<typeof Client>;

export const ClientListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  type: ClientType.optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type ClientListQuery = z.infer<typeof ClientListQuery>;

export const ClientListResponse = z.object({ items: z.array(Client) });
export type ClientListResponse = z.infer<typeof ClientListResponse>;

/** 409 when the company already has a client with this CUI (archived or not). */
export const ClientConflictResponse = ErrorResponse.extend({
  details: z.object({ existingClientId: z.uuid(), existingArchived: z.boolean() }),
});
export type ClientConflictResponse = z.infer<typeof ClientConflictResponse>;

// ---------------------------------------------------------------------------------------------
// ANAF diff-and-confirm (D-02): the diff reads, the owner applies chosen fields through PATCH
// ---------------------------------------------------------------------------------------------

/** The client fields that are compared with an ANAF proposal (CLIENT_DIFF_FIELDS in @bh/fiscal). */
export const AnafDiffFields = z.object({
  name: z.string().nullable(),
  registrationNumber: z.string().nullable(),
  vatPayer: z.boolean().nullable(),
  countyCode: z.string().nullable(),
  sector: z.number().int().nullable(),
  city: z.string().nullable(),
  street: z.string().nullable(),
  streetNumber: z.string().nullable(),
  addressDetails: z.string().nullable(),
  postalCode: z.string().nullable(),
});
export type AnafDiffFields = z.infer<typeof AnafDiffFields>;

const diffValue = z.union([z.string(), z.number(), z.boolean()]).nullable();

export const AnafDiffChange = z.object({
  field: z.enum([
    'name',
    'registrationNumber',
    'vatPayer',
    'countyCode',
    'sector',
    'city',
    'street',
    'streetNumber',
    'addressDetails',
    'postalCode',
  ]),
  from: diffValue,
  to: diffValue,
});

/**
 * Result of POST /v1/clients/:id/anaf-diff. Only `found` carries current and proposed; every other
 * status means ANAF could not confirm (the owner keeps the stored values). Nothing is written.
 */
export const AnafDiffResponse = z.object({
  status: z.enum(['found', 'not_found', 'invalid_input', 'unavailable']),
  current: AnafDiffFields.optional(),
  proposed: AnafDiffFields.optional(),
  changes: z.array(AnafDiffChange),
  warnings: z.array(z.string()),
});
export type AnafDiffResponse = z.infer<typeof AnafDiffResponse>;
