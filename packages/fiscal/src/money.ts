import { Decimal as BaseDecimal } from 'decimal.js';

// Module-private clone: money arithmetic never inherits global Decimal settings and always
// rounds half away from zero (EN 16931 / RESEARCH A8).
const MoneyDecimal = BaseDecimal.clone({ precision: 40, rounding: BaseDecimal.ROUND_HALF_UP });

export type Decimal = InstanceType<typeof MoneyDecimal>;

const PLAIN_DECIMAL = /^-?\d+(\.\d+)?$/;

/** Parse a plain decimal string. JS numbers are rejected on purpose (RESEARCH Pitfall 9). */
export function D(value: string): Decimal {
  if (typeof value !== 'string') {
    throw new TypeError('D() accepts decimal strings only, never JS numbers');
  }
  if (!PLAIN_DECIMAL.test(value)) {
    throw new TypeError(`Not a plain decimal string: ${JSON.stringify(value)}`);
  }
  return new MoneyDecimal(value);
}

/** Round ROUND_HALF_UP to `dp` decimals (default 2) and return fixed-decimal text. */
export function roundMoney(value: Decimal | string, dp = 2): string {
  const d = typeof value === 'string' ? D(value) : value;
  return d.toFixed(dp, MoneyDecimal.ROUND_HALF_UP);
}
