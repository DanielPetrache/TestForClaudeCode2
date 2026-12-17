import { describe, expect, it } from 'vitest';
import { isValidCui, isValidFiscalCode, isValidVatNumber, normalizeCui } from '../src/cui';

describe('isValidCui', () => {
  it.each(['14399840', '5022670', '2816464', '18547290'])('accepts the real CUI %s', (v) => {
    expect(isValidCui(v)).toBe(true);
  });

  it.each(['14399841', '99999999', '1', '12345678901', 'abc'])('rejects %s', (v) => {
    expect(isValidCui(v)).toBe(false);
  });
});

describe('normalizeCui', () => {
  it('strips spaces, case and the RO prefix', () => {
    expect(normalizeCui(' ro 14399840 ')).toBe('14399840');
    expect(normalizeCui('RO14399840')).toBe('14399840');
    expect(normalizeCui('14399840')).toBe('14399840');
  });

  it('returns null for non-numeric or out-of-range input', () => {
    expect(normalizeCui('ROMANIA')).toBeNull();
    expect(normalizeCui('1234567890123')).toBeNull();
    expect(normalizeCui('1')).toBeNull();
    expect(normalizeCui('')).toBeNull();
  });
});

describe('isValidVatNumber', () => {
  it('requires the RO prefix and a valid CUI', () => {
    expect(isValidVatNumber('RO14399840')).toBe(true);
    expect(isValidVatNumber('14399840')).toBe(false);
    expect(isValidVatNumber('RO14399841')).toBe(false);
  });
});

describe('isValidFiscalCode', () => {
  it('accepts a valid CUI', () => {
    expect(isValidFiscalCode('14399840')).toBe(true);
  });

  it('accepts a 13-digit value in CNP format', () => {
    expect(isValidFiscalCode('1800101123456')).toBe(true);
  });

  it('rejects a bad CUI checksum and short garbage', () => {
    expect(isValidFiscalCode('14399841')).toBe(false);
    expect(isValidFiscalCode('123')).toBe(false);
  });
});
