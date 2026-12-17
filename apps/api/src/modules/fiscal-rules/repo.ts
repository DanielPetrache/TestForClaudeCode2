import type { VatRateRow } from '@bh/fiscal/vat-resolve';
import type { DbOrTx } from '../../db/client';

// RED stub: replaced by the real implementation in the GREEN commit.
export async function loadVatRates(_db: DbOrTx): Promise<VatRateRow[]> {
  throw new Error('not implemented');
}

export async function loadFiscalParameter(_db: DbOrTx, _key: string, _date: string): Promise<string | null> {
  throw new Error('not implemented');
}
