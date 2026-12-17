import { describe, expect, it } from 'vitest';
import { formatDocumentNumber, nextNumberFromLastIssued } from '../src/number-format';

describe('formatDocumentNumber', () => {
  it('pads with zeros after the prefix and a space', () => {
    expect(formatDocumentNumber('ABC', 4, 42)).toBe('ABC 0042');
    expect(formatDocumentNumber('F', 1, 7)).toBe('F 7');
  });

  it('does not truncate a longer number', () => {
    expect(formatDocumentNumber('ABC', 4, 10000)).toBe('ABC 10000');
  });

  it.each([0, -1, 1.5])('rejects number %s', (n) => {
    expect(() => formatDocumentNumber('ABC', 4, n)).toThrow(RangeError);
  });

  it('rejects padWidth 0', () => {
    expect(() => formatDocumentNumber('ABC', 0, 1)).toThrow(RangeError);
  });
});

describe('nextNumberFromLastIssued', () => {
  it('adds one to the last issued number', () => {
    expect(nextNumberFromLastIssued(42)).toBe(43);
  });

  it('starts a fresh series at 1', () => {
    expect(nextNumberFromLastIssued(0)).toBe(1);
  });

  it.each([-1, 1.5])('rejects %s', (n) => {
    expect(() => nextNumberFromLastIssued(n)).toThrow(RangeError);
  });
});
