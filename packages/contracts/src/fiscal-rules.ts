import { z } from 'zod';
import { isoDate } from './common';

/** Query of GET /v1/fiscal/vat-rates; the date defaults to today in Europe/Bucharest. */
export const VatRatesQuery = z.object({ date: isoDate.optional() });
export type VatRatesQuery = z.infer<typeof VatRatesQuery>;

/**
 * VAT rates in force on `date`, as decimal strings. standard and reduced are null before the
 * first dated row; zero and exempt are always '0.00'.
 */
export const VatRatesResponse = z.object({
  date: isoDate,
  standard: z.string().nullable(),
  reduced: z.string().nullable(),
  zero: z.string(),
  exempt: z.string(),
});
export type VatRatesResponse = z.infer<typeof VatRatesResponse>;
