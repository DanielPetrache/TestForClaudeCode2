import { describe, expect, it } from 'vitest';
import { vatRateOn, vatStatusOn, type VatPeriod, type VatRateRow } from '../src/vat-resolve';

const periods: VatPeriod[] = [
  { validFrom: '2024-01-01', status: 'non_payer', vatNumber: null },
  { validFrom: '2027-01-01', status: 'payer', vatNumber: 'RO14399840' },
];

describe('vatStatusOn', () => {
  it('returns null before the first period', () => {
    expect(vatStatusOn(periods, '2023-12-31')).toBeNull();
  });

  it('returns the period that starts on the given date', () => {
    expect(vatStatusOn(periods, '2024-01-01')?.status).toBe('non_payer');
    expect(vatStatusOn(periods, '2027-01-01')?.status).toBe('payer');
  });

  it('returns the previous period on the day before the next valid_from', () => {
    expect(vatStatusOn(periods, '2026-12-31')?.status).toBe('non_payer');
  });

  it('keeps the latest period open-ended', () => {
    expect(vatStatusOn(periods, '2030-05-05')?.status).toBe('payer');
  });

  it('does not depend on input order and does not mutate it', () => {
    const reversed = [...periods].reverse();
    const snapshot = JSON.stringify(reversed);
    expect(vatStatusOn(reversed, '2028-01-01')?.status).toBe('payer');
    expect(JSON.stringify(reversed)).toBe(snapshot);
  });

  it('returns null for no periods', () => {
    expect(vatStatusOn([], '2026-01-01')).toBeNull();
  });

  it('returns the original element (generic over extra fields)', () => {
    const rich = [{ ...periods[0]!, id: 'p1' }];
    expect(vatStatusOn(rich, '2025-01-01')?.id).toBe('p1');
  });
});

const rates: VatRateRow[] = [
  { category: 'standard', rate: '19.00', validFrom: '2025-01-01' },
  { category: 'standard', rate: '21.00', validFrom: '2025-08-01' },
  { category: 'reduced', rate: '9.00', validFrom: '2025-01-01' },
  { category: 'reduced', rate: '11.00', validFrom: '2025-08-01' },
];

describe('vatRateOn', () => {
  it('switches the standard rate on 2025-08-01', () => {
    expect(vatRateOn(rates, 'standard', '2025-07-31')).toBe('19.00');
    expect(vatRateOn(rates, 'standard', '2025-08-01')).toBe('21.00');
  });

  it('switches the reduced rate on 2025-08-01', () => {
    expect(vatRateOn(rates, 'reduced', '2025-07-31')).toBe('9.00');
    expect(vatRateOn(rates, 'reduced', '2025-08-01')).toBe('11.00');
  });

  it('returns null before the first row', () => {
    expect(vatRateOn(rates, 'standard', '2024-12-31')).toBeNull();
  });

  it('returns 0.00 for zero and exempt on any date without a table row', () => {
    expect(vatRateOn([], 'zero', '2020-01-01')).toBe('0.00');
    expect(vatRateOn([], 'exempt', '2030-01-01')).toBe('0.00');
  });
});
