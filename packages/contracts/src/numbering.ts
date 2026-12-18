import { z } from 'zod';

/** D-05: invoice and proforma series only (receipts and fiscal receipts are out of scope). */
export const DocumentType = z.enum(['invoice', 'proforma']);
export type DocumentType = z.infer<typeof DocumentType>;

/** One to ten ASCII letters or digits, upper-cased before the check. */
const prefix = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,10}$/, 'Expected 1-10 letters or digits (A-Z, 0-9)');

const padWidth = z.number().int().min(1).max(10);

/** SmartBill's last issued number (D-06); the largest value keeps next_number inside a 32-bit integer. */
const lastIssuedNumber = z.number().int().min(0).max(2147483646);

export const CreateSeriesRequest = z
  .object({
    documentType: DocumentType,
    prefix,
    padWidth: padWidth.default(4),
    lastIssuedNumber,
  })
  .strict();
export type CreateSeriesRequest = z.infer<typeof CreateSeriesRequest>;

/** The counter itself can never be set: only the seed (and the prefix and width) before the first allocation. */
export const PatchSeriesRequest = z
  .object({ prefix, padWidth, lastIssuedNumber })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'At least one field is required' });
export type PatchSeriesRequest = z.infer<typeof PatchSeriesRequest>;

export const Series = z.object({
  id: z.uuid(),
  documentType: DocumentType,
  prefix: z.string(),
  padWidth: z.number().int(),
  initialNextNumber: z.number().int(),
  nextNumber: z.number().int(),
  /** The number the next document will carry, e.g. 'ABC 0043' (D-07: prefix, one space, zero-padded). */
  nextNumberPreview: z.string(),
  /** True once the first number was allocated; prefix, width and seed are then frozen. */
  inUse: z.boolean(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Series = z.infer<typeof Series>;

export const SeriesListQuery = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type SeriesListQuery = z.infer<typeof SeriesListQuery>;

export const NextNumberResponse = z.object({
  nextNumber: z.number().int(),
  formatted: z.string(),
});
export type NextNumberResponse = z.infer<typeof NextNumberResponse>;
