/**
 * CNP format check only: 13 digits, first digit 1-9, digits 4-5 month 01-12, digits 6-7 day 01-31.
 * The check digit is deliberately not enforced (RESEARCH A2: the checksum was not verified).
 */
export function isValidCnpFormat(raw: string): boolean {
  if (!/^[1-9]\d{12}$/.test(raw)) return false;
  const month = Number(raw.slice(3, 5));
  const day = Number(raw.slice(5, 7));
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}
