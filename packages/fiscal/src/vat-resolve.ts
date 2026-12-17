export type VatPayerStatus = 'non_payer' | 'payer';

export interface VatPeriod {
  validFrom: string;
  status: VatPayerStatus;
  vatNumber: string | null;
}

export type VatCategory = 'standard' | 'reduced' | 'zero' | 'exempt';

export interface VatRateRow {
  category: 'standard' | 'reduced';
  rate: string;
  validFrom: string;
}

/**
 * The regime in force on `date` (YYYY-MM-DD): the element with the greatest validFrom <= date.
 * Start-date-only effective dating (RESEARCH Pattern 1); ISO dates compare lexicographically.
 * Never mutates or sorts the input.
 */
export function vatStatusOn<T extends VatPeriod>(periods: readonly T[], date: string): T | null {
  let best: T | null = null;
  for (const period of periods) {
    if (period.validFrom <= date && (best === null || period.validFrom > best.validFrom)) {
      best = period;
    }
  }
  return best;
}

/**
 * The VAT rate in force on `date`. Zero and exempt are always '0.00'; standard and reduced come
 * from the row with the greatest validFrom <= date for that category, or null when none applies.
 */
export function vatRateOn(rows: readonly VatRateRow[], category: VatCategory, date: string): string | null {
  if (category === 'zero' || category === 'exempt') return '0.00';
  let best: VatRateRow | null = null;
  for (const row of rows) {
    if (row.category === category && row.validFrom <= date && (best === null || row.validFrom > best.validFrom)) {
      best = row;
    }
  }
  return best === null ? null : best.rate;
}
