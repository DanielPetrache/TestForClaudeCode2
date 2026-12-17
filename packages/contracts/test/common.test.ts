import { describe, expect, it } from 'vitest';
import {
  boundedText,
  COUNTY_CODES,
  countyCode,
  decimalString,
  isoDate,
  sector,
  unitPriceString,
  uuidParam,
} from '../src/common';

describe('unitPriceString', () => {
  it.each(['0', '0.0000', '10.5', '9999999999.9999'])('accepts %s', (v) => {
    expect(unitPriceString.safeParse(v).success).toBe(true);
  });

  it.each(['-0.01', '10.12345', '10000000000', '', ' 1', '1e3', '007'])('rejects %j', (v) => {
    expect(unitPriceString.safeParse(v).success).toBe(false);
  });

  it('rejects a JSON number', () => {
    expect(unitPriceString.safeParse(10.5).success).toBe(false);
  });
});

describe('decimalString', () => {
  it('accepts a negative decimal', () => {
    expect(decimalString.safeParse('-12.5').success).toBe(true);
  });

  it.each(['12.', '.5', '1e3', ''])('rejects %j', (v) => {
    expect(decimalString.safeParse(v).success).toBe(false);
  });

  it('rejects a JSON number', () => {
    expect(decimalString.safeParse(12.5).success).toBe(false);
  });
});

describe('isoDate', () => {
  it('accepts real dates and rejects impossible ones', () => {
    expect(isoDate.safeParse('2027-01-01').success).toBe(true);
    expect(isoDate.safeParse('2027-02-30').success).toBe(false);
    expect(isoDate.safeParse('2027-1-1').success).toBe(false);
  });
});

describe('uuidParam', () => {
  it('requires a uuid id', () => {
    expect(uuidParam.safeParse({ id: '0198a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b' }).success).toBe(true);
    expect(uuidParam.safeParse({ id: 'nope' }).success).toBe(false);
  });
});

describe('countyCode and sector', () => {
  it.each(['B', 'CJ', 'BC', 'IF'])('accepts county %s', (v) => {
    expect(countyCode.safeParse(v).success).toBe(true);
  });

  it.each(['XX', 'b'])('rejects county %s', (v) => {
    expect(countyCode.safeParse(v).success).toBe(false);
  });

  it('lists the 42 ISO 3166-2:RO suffixes', () => {
    expect(COUNTY_CODES).toHaveLength(42);
    expect(new Set(COUNTY_CODES).size).toBe(42);
  });

  it('sector is an integer 1-6', () => {
    expect(sector.safeParse(1).success).toBe(true);
    expect(sector.safeParse(6).success).toBe(true);
    expect(sector.safeParse(0).success).toBe(false);
    expect(sector.safeParse(7).success).toBe(false);
    expect(sector.safeParse(1.5).success).toBe(false);
  });
});

describe('boundedText', () => {
  const name = boundedText(1, 200);

  it('rejects empty and whitespace-only', () => {
    expect(name.safeParse('').success).toBe(false);
    expect(name.safeParse('   ').success).toBe(false);
  });

  it('counts length in code points', () => {
    expect(name.safeParse('ș'.repeat(200)).success).toBe(true);
    expect(name.safeParse('ș'.repeat(201)).success).toBe(false);
  });

  it('trims the value', () => {
    expect(name.parse('  ACME  ')).toBe('ACME');
  });
});
