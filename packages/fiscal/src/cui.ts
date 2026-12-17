import { isValidCnpFormat } from './cnp';

// Weights applied right-aligned to the digits before the check digit (RESEARCH, ANAF section).
const KEY_REVERSED = [2, 3, 5, 7, 1, 2, 3, 5, 7];

/** Trim, drop whitespace, upper-case, strip a leading RO only when digits follow; 2-10 digits or null. */
export function normalizeCui(raw: string): string | null {
  let value = raw.replace(/\s+/g, '').toUpperCase();
  if (/^RO\d/.test(value)) value = value.slice(2);
  return /^\d{2,10}$/.test(value) ? value : null;
}

/** CUI check digit: (sum * 10) mod 11, where 10 becomes 0. Input must be digits only (see normalizeCui). */
export function isValidCui(digits: string): boolean {
  if (!/^\d{2,10}$/.test(digits)) return false;
  const body = digits.slice(0, -1).split('').map(Number).reverse();
  const sum = body.reduce((acc, d, i) => acc + d * (KEY_REVERSED[i] ?? 0), 0);
  let check = (sum * 10) % 11;
  if (check === 10) check = 0;
  return check === Number(digits.slice(-1));
}

/** VAT number: the literal 'RO' prefix followed by a valid CUI. */
export function isValidVatNumber(raw: string): boolean {
  const match = /^RO(\d{2,10})$/.exec(raw);
  return match !== null && isValidCui(match[1] ?? '');
}

/**
 * Company fiscal code: digits only (callers run normalizeCui first). A valid CUI, or a 13-digit
 * CNP-format value because a PFA may be identified by its owner's CNP (RESEARCH A1).
 */
export function isValidFiscalCode(raw: string): boolean {
  if (/^\d{13}$/.test(raw)) return isValidCnpFormat(raw);
  return isValidCui(raw);
}
