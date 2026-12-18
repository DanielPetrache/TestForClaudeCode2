import { z } from 'zod';
import { boundedText, unitPriceString } from './common';

/** UN/ECE Rec 20 unit codes the PFA bills in: piece, hour, day, month (RESEARCH A5). */
export const UnitCode = z.enum(['C62', 'HUR', 'DAY', 'MON']);
export type UnitCode = z.infer<typeof UnitCode>;

/** A service stores the VAT category only; the rate in force is resolved by date (ADR 0001). */
export const ServiceVatCategory = z.enum(['standard', 'reduced', 'zero', 'exempt']);
export type ServiceVatCategory = z.infer<typeof ServiceVatCategory>;

const description = z.string().trim().max(1000);

export const CreateServiceRequest = z
  .object({
    name: boundedText(1, 200),
    description: description.optional(),
    // Net unit price as a decimal string with at most 4 decimals; never a JSON number, never rounded.
    unitPrice: unitPriceString,
    unitCode: UnitCode.default('C62'),
    vatCategory: ServiceVatCategory,
  })
  .strict();
export type CreateServiceRequest = z.infer<typeof CreateServiceRequest>;

export const PatchServiceRequest = z
  .object({
    name: boundedText(1, 200),
    description: description.nullable(),
    unitPrice: unitPriceString,
    unitCode: UnitCode,
    vatCategory: ServiceVatCategory,
  })
  .partial()
  .strict();
export type PatchServiceRequest = z.infer<typeof PatchServiceRequest>;

export const Service = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  unitPrice: z.string(),
  unitCode: UnitCode,
  currency: z.literal('RON'),
  vatCategory: ServiceVatCategory,
  /** The VAT rate in force today for the category ('21.00'), or null when no rate is on file yet. */
  vatRateEffective: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Service = z.infer<typeof Service>;

export const ServiceListQuery = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type ServiceListQuery = z.infer<typeof ServiceListQuery>;
