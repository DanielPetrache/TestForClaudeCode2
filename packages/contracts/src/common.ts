// RED stub: replaced in the GREEN commit.
import { z } from 'zod';
const notImplemented = (): never => {
  throw new Error('not implemented');
};
export const decimalString = { safeParse: notImplemented, parse: notImplemented } as unknown as z.ZodString;
export const unitPriceString = decimalString;
export const isoDate = decimalString as unknown as z.ZodType<string>;
export const uuidParam = decimalString as unknown as z.ZodObject<{ id: z.ZodUUID }>;
export const COUNTY_CODES = [] as unknown as readonly string[];
export const countyCode = decimalString;
export const sector = decimalString;
export function boundedText(_min: number, _max: number): z.ZodType<string> {
  return decimalString as unknown as z.ZodType<string>;
}
