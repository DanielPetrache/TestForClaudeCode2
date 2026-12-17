// RED stub: replaced in the GREEN commit.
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
export function vatStatusOn<T extends VatPeriod>(_periods: readonly T[], _date: string): T | null {
  throw new Error('not implemented');
}
export function vatRateOn(_rows: readonly VatRateRow[], _category: VatCategory, _date: string): string | null {
  throw new Error('not implemented');
}
