import { describe, expect, it } from 'vitest';
import { codePointLength, normalizeRoText, roNameKey } from '../src/ro-text';

describe('normalizeRoText', () => {
  it('maps cedilla s to comma-below and trims', () => {
    expect(normalizeRoText('  BUCUREŞTI  ')).toBe('BUCUREȘTI');
  });

  it('maps cedilla t', () => {
    expect(normalizeRoText('Ţară')).toBe('Țară');
    expect(normalizeRoText('ţară')).toBe('țară');
  });

  it('maps s + combining cedilla to comma-below s', () => {
    expect(normalizeRoText('ş')).toBe('ș');
    expect(normalizeRoText('ţ')).toBe('ț');
    expect(normalizeRoText('Ş')).toBe('Ș');
    expect(normalizeRoText('Ţ')).toBe('Ț');
  });

  it('collapses whitespace runs', () => {
    expect(normalizeRoText('a   b')).toBe('a b');
    expect(normalizeRoText('a \t\n b')).toBe('a b');
  });

  it('leaves comma-below input unchanged', () => {
    expect(normalizeRoText('șțȘȚ')).toBe('șțȘȚ');
  });
});

describe('roNameKey', () => {
  it('equates cedilla/upper and comma-below/lower variants', () => {
    expect(roNameKey('Consultanţă IT')).toBe(roNameKey('consultanță it'));
  });
});

describe('codePointLength', () => {
  it('counts code points', () => {
    expect(codePointLength('ș'.repeat(200))).toBe(200);
    expect(codePointLength('a\u{1F600}')).toBe(2);
  });
});
