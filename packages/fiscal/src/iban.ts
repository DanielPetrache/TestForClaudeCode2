import { electronicFormatIBAN, isValidIBAN } from 'ibantools';

/** Electronic format: upper case, no spaces. Returns an empty string when the input has no IBAN content. */
export function normalizeIban(raw: string): string {
  return electronicFormatIBAN(raw) ?? '';
}

/** ISO 13616 validation (country length and mod-97) after normalising; ibantools rejects spaced input. */
export function isValidIban(raw: string): boolean {
  const normalized = normalizeIban(raw);
  return normalized !== '' && isValidIBAN(normalized);
}
