import { describe, expect, it } from 'vitest';
import { isValidIban, normalizeIban } from '../src/iban';

describe('isValidIban', () => {
  it('accepts the registry example', () => {
    expect(isValidIban('RO49AAAA1B31007593840000')).toBe(true);
  });

  it('accepts spaced input', () => {
    expect(isValidIban('RO49 AAAA 1B31 0075 9384 0000')).toBe(true);
  });

  it('rejects a changed last digit', () => {
    expect(isValidIban('RO49AAAA1B31007593840001')).toBe(false);
  });

  it('rejects empty input', () => {
    expect(isValidIban('')).toBe(false);
  });
});

describe('normalizeIban', () => {
  it('upper-cases and removes spaces', () => {
    expect(normalizeIban('ro49 aaaa 1b31 0075 9384 0000')).toBe('RO49AAAA1B31007593840000');
  });
});
