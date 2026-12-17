import { z } from 'zod';
import { boundedText, countyCode, isoDate, sector } from './common';

/**
 * Structured Romanian address. Sector 1-6 is allowed only for county 'B' (Bucharest) and is
 * required there, so a Bucharest address is never ambiguous.
 */
export const CompanyAddress = z
  .strictObject({
    country: z.literal('RO').default('RO'),
    countyCode,
    sector: sector.optional(),
    city: boundedText(1, 100),
    street: boundedText(1, 200).optional(),
    streetNumber: boundedText(1, 20).optional(),
    addressDetails: boundedText(1, 300).optional(),
    postalCode: z
      .string()
      .regex(/^\d{6}$/, 'Expected a six-digit postal code')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.countyCode === 'B' && value.sector === undefined) {
      ctx.addIssue({ code: 'custom', path: ['sector'], message: 'Sector (1-6) is required for Bucharest' });
    }
    if (value.countyCode !== 'B' && value.sector !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['sector'], message: 'Sector is allowed only for county B' });
    }
  });
export type CompanyAddress = z.infer<typeof CompanyAddress>;

/**
 * Body of PUT /v1/company. Strict: fiscalLockDate, entityType and any unknown key are rejected
 * (mass assignment, T-1-24). fiscalCode (CUI with check digit or CNP format) is verified by the API,
 * which owns the @bh/fiscal validators.
 */
export const PutCompanyRequest = z.strictObject({
  legalName: boundedText(1, 200),
  fiscalCode: z.string().trim().min(2).max(20),
  registrationNumber: boundedText(1, 50).optional(),
  caenCode: z
    .string()
    .regex(/^\d{4}$/, 'Expected a four-digit CAEN code')
    .optional(),
  address: CompanyAddress,
  email: z.email().max(254).optional(),
  phone: boundedText(1, 30).optional(),
});
export type PutCompanyRequest = z.infer<typeof PutCompanyRequest>;

/** Address as stored: every part may be absent until the owner fills the profile. */
export const CompanyAddressResponse = z.object({
  country: z.literal('RO'),
  countyCode: countyCode.nullable(),
  sector: sector.nullable(),
  city: z.string().nullable(),
  street: z.string().nullable(),
  streetNumber: z.string().nullable(),
  addressDetails: z.string().nullable(),
  postalCode: z.string().nullable(),
});
export type CompanyAddressResponse = z.infer<typeof CompanyAddressResponse>;

export const CompanyProfile = z.object({
  id: z.uuid(),
  legalName: z.string(),
  entityType: z.literal('pfa'),
  fiscalCode: z.string().nullable(),
  registrationNumber: z.string().nullable(),
  caenCode: z.string().nullable(),
  address: CompanyAddressResponse,
  email: z.string().nullable(),
  phone: z.string().nullable(),
  /** Read-only: set by invoice issuing in Phase 2, never by the client. */
  fiscalLockDate: isoDate.nullable(),
});
export type CompanyProfile = z.infer<typeof CompanyProfile>;
