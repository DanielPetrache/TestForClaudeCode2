import { describe, expect, it } from 'vitest';
import { isValidCnpFormat } from '../src/cnp';

describe('isValidCnpFormat', () => {
  it('accepts 13 digits with a plausible month and day', () => {
    expect(isValidCnpFormat('1800101123456')).toBe(true);
    expect(isValidCnpFormat('6001231123456')).toBe(true);
  });

  it('rejects 12 or 14 digits', () => {
    expect(isValidCnpFormat('180010112345')).toBe(false);
    expect(isValidCnpFormat('18001011234567')).toBe(false);
  });

  it('rejects a leading zero', () => {
    expect(isValidCnpFormat('0800101123456')).toBe(false);
  });

  it('rejects month 13 and month 00', () => {
    expect(isValidCnpFormat('1801301123456')).toBe(false);
    expect(isValidCnpFormat('1800001123456')).toBe(false);
  });

  it('rejects day 00 and day 32', () => {
    expect(isValidCnpFormat('1800100123456')).toBe(false);
    expect(isValidCnpFormat('1800132123456')).toBe(false);
  });

  it('rejects non-digits', () => {
    expect(isValidCnpFormat('18001011234ab')).toBe(false);
  });
});
