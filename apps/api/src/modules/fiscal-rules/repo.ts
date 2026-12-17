import type { VatRateRow } from '@bh/fiscal/vat-resolve';
import { and, desc, eq, lte } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { fiscalParameters, vatRates } from '../../db/schema/fiscal-rules';

/** Every dated VAT rate row; callers resolve the rate for a date with vatRateOn from @bh/fiscal. */
export async function loadVatRates(db: DbOrTx): Promise<VatRateRow[]> {
  const rows = await db
    .select({ category: vatRates.category, rate: vatRates.rate, validFrom: vatRates.validFrom })
    .from(vatRates);
  return rows.map((row) => ({
    category: row.category as VatRateRow['category'],
    rate: row.rate,
    validFrom: row.validFrom,
  }));
}

/** The parameter value in force on `date` (greatest valid_from <= date) as a decimal string, or null. */
export async function loadFiscalParameter(db: DbOrTx, key: string, date: string): Promise<string | null> {
  const [row] = await db
    .select({ value: fiscalParameters.value })
    .from(fiscalParameters)
    .where(and(eq(fiscalParameters.key, key), lte(fiscalParameters.validFrom, date)))
    .orderBy(desc(fiscalParameters.validFrom))
    .limit(1);
  return row?.value ?? null;
}
