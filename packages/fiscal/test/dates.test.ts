import { describe, expect, it } from 'vitest';
import { isIsoDate, todayBucharest } from '../src/dates';

describe('todayBucharest', () => {
  it('rolls over to the next day at 22:30Z in winter (UTC+2)', () => {
    expect(todayBucharest(new Date('2026-12-31T22:30:00Z'))).toBe('2027-01-01');
  });

  it('stays on the same day at 21:30Z in winter', () => {
    expect(todayBucharest(new Date('2026-12-31T21:30:00Z'))).toBe('2026-12-31');
  });

  it('rolls over at 21:30Z in summer (UTC+3)', () => {
    expect(todayBucharest(new Date('2026-07-01T21:30:00Z'))).toBe('2026-07-02');
  });
});

describe('isIsoDate', () => {
  it('accepts real dates', () => {
    expect(isIsoDate('2027-01-01')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
  });

  it('rejects impossible or malformed dates', () => {
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(isIsoDate('2027-13-01')).toBe(false);
    expect(isIsoDate('2027-1-1')).toBe(false);
    expect(isIsoDate('not a date')).toBe(false);
  });
});
