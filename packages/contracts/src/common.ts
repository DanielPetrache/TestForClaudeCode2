import { z } from 'zod';

// Money crosses the API as a decimal string. A JSON number is a type error, never coerced
// (RESEARCH Pitfall 9, threat T-1-12).

/** Signed decimal with up to 4 fraction digits, max 30 characters. */
export const decimalString = z
  .string()
  .max(30)
  .regex(/^-?(0|[1-9]\d*)(\.\d{1,4})?$/, 'Expected a decimal string such as "12.50"');

/** Non-negative unit price that fits NUMERIC(14,4). */
export const unitPriceString = z
  .string()
  .regex(/^(0|[1-9]\d{0,9})(\.\d{1,4})?$/, 'Expected a non-negative decimal string with up to 4 decimals');

/** Calendar date YYYY-MM-DD (impossible dates such as 2027-02-30 are rejected). */
export const isoDate: z.ZodType<string> = z.iso.date();

export const uuidParam = z.object({ id: z.uuid() });

/** The 42 ISO 3166-2:RO suffixes (RESEARCH data model notes). */
export const COUNTY_CODES = [
  'AB', 'AR', 'AG', 'BC', 'BH', 'BN', 'BT', 'BV', 'BR', 'B', 'BZ', 'CS', 'CL', 'CJ', 'CT', 'CV',
  'DB', 'DJ', 'GL', 'GR', 'GJ', 'HR', 'HD', 'IL', 'IS', 'IF', 'MM', 'MH', 'MS', 'NT', 'OT', 'PH',
  'SM', 'SJ', 'SB', 'SV', 'TR', 'TM', 'TL', 'VS', 'VL', 'VN',
] as const;

export const countyCode = z.enum(COUNTY_CODES);

/** Bucharest sector, 1-6. */
export const sector = z.number().int().min(1).max(6);

/** Trimmed text whose length is counted in code points, so Romanian diacritics count once. */
export function boundedText(min: number, max: number): z.ZodType<string> {
  return z
    .string()
    .trim()
    .refine((v) => Array.from(v).length >= min, { message: `Must be at least ${min} character(s)` })
    .refine((v) => Array.from(v).length <= max, { message: `Must be at most ${max} characters` });
}
