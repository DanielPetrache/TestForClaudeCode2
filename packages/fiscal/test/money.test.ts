import { describe, expect, it } from 'vitest';
import { D, roundMoney } from '../src/money';

describe('D', () => {
  it('adds decimals exactly (0.1 + 0.2 equals 0.3)', () => {
    expect(D('0.1').plus(D('0.2')).equals(D('0.3'))).toBe(true);
  });

  it('throws TypeError for a JS number', () => {
    expect(() => D(0.1 as unknown as string)).toThrow(TypeError);
  });

  it('throws for a malformed decimal string', () => {
    expect(() => D('abc')).toThrow();
    expect(() => D('')).toThrow();
    expect(() => D('1e3')).toThrow();
  });
});

describe('roundMoney', () => {
  it('rounds half up to 2 decimals', () => {
    expect(roundMoney('2.345')).toBe('2.35');
  });

  it('rounds negative halves away from zero', () => {
    expect(roundMoney('-2.345')).toBe('-2.35');
  });

  it('rounds down below the half', () => {
    expect(roundMoney('2.344')).toBe('2.34');
  });

  it('pads to fixed decimals', () => {
    expect(roundMoney('10')).toBe('10.00');
  });

  it('honours an explicit decimal places argument', () => {
    expect(roundMoney('1.23456', 4)).toBe('1.2346');
  });

  it('accepts a Decimal', () => {
    expect(roundMoney(D('0.1').plus(D('0.2')))).toBe('0.30');
  });
});
