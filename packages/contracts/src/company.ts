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

// ---------------------------------------------------------------------------------------------
// VAT status periods (start-date-only effective dating, ADR 0001)
// ---------------------------------------------------------------------------------------------

export const VatPayerStatus = z.enum(['non_payer', 'payer']);
export type VatPayerStatus = z.infer<typeof VatPayerStatus>;

const vatNumberInput = z.string().trim().min(3).max(20);

/**
 * Body of POST /v1/company/vat-periods. A payer needs an RO VAT number and a non-payer must not
 * carry one (mirrors the database CHECK); the check digit is verified by the API.
 */
export const CreateVatPeriodRequest = z
  .strictObject({
    validFrom: isoDate,
    status: VatPayerStatus,
    vatNumber: vatNumberInput.optional(),
    note: boundedText(1, 300).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.status === 'payer' && value.vatNumber === undefined) {
      ctx.addIssue({ code: 'custom', path: ['vatNumber'], message: 'A VAT payer period needs a VAT number' });
    }
    if (value.status === 'non_payer' && value.vatNumber !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['vatNumber'], message: 'A non-payer period must not have a VAT number' });
    }
  });
export type CreateVatPeriodRequest = z.infer<typeof CreateVatPeriodRequest>;

/** Body of PATCH /v1/company/vat-periods/:id. null clears vatNumber or note. */
export const PatchVatPeriodRequest = z
  .strictObject({
    validFrom: isoDate.optional(),
    status: VatPayerStatus.optional(),
    vatNumber: vatNumberInput.nullable().optional(),
    note: boundedText(1, 300).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' });
export type PatchVatPeriodRequest = z.infer<typeof PatchVatPeriodRequest>;

export const VatPeriod = z.object({
  id: z.uuid(),
  validFrom: isoDate,
  status: VatPayerStatus,
  vatNumber: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type VatPeriod = z.infer<typeof VatPeriod>;

export const VatStatusQuery = z.object({ date: isoDate.optional() });
export type VatStatusQuery = z.infer<typeof VatStatusQuery>;

/** The VAT regime in force on a date (404 no_regime_on_date when none is). */
export const VatStatusResponse = z.object({
  validFrom: isoDate,
  status: VatPayerStatus,
  vatNumber: z.string().nullable(),
});
export type VatStatusResponse = z.infer<typeof VatStatusResponse>;

// ---------------------------------------------------------------------------------------------
// Bank accounts (IBAN). Archived, never deleted.
// ---------------------------------------------------------------------------------------------

const currencyCode = z.string().regex(/^[A-Z]{3}$/, 'Expected a three-letter upper-case currency code');

export const BankAccount = z.object({
  id: z.uuid(),
  /** Electronic format: upper case, no spaces. */
  iban: z.string(),
  bankName: z.string().nullable(),
  currency: z.string(),
  isDefault: z.boolean(),
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type BankAccount = z.infer<typeof BankAccount>;

/** Body of POST /v1/company/bank-accounts. The IBAN is verified (mod-97) and normalised by the API. */
export const CreateBankAccountRequest = z.strictObject({
  iban: z.string().trim().min(5).max(50),
  bankName: boundedText(1, 100).optional(),
  currency: currencyCode.default('RON'),
  isDefault: z.boolean().default(false),
});
export type CreateBankAccountRequest = z.infer<typeof CreateBankAccountRequest>;

/** Body of PATCH /v1/company/bank-accounts/:id. The IBAN itself is immutable: archive and add a new account. */
export const PatchBankAccountRequest = z
  .strictObject({
    bankName: boundedText(1, 100).nullable().optional(),
    currency: currencyCode.optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' });
export type PatchBankAccountRequest = z.infer<typeof PatchBankAccountRequest>;

export const BankAccountListQuery = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type BankAccountListQuery = z.infer<typeof BankAccountListQuery>;
