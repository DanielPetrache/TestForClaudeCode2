// Cedilla forms (U+015E/U+015F/U+0162/U+0163) come back from ANAF and legacy keyboards; the
// canonical Romanian forms are comma-below (U+0218/U+0219/U+021A/U+021B). RESEARCH Pitfall 2.
const CEDILLA_TO_COMMA_BELOW: Readonly<Record<string, string>> = {
  '\u015F': '\u0219',
  '\u0163': '\u021B',
  '\u015E': '\u0218',
  '\u0162': '\u021A',
};

/** NFC, cedilla to comma-below, trim and collapse whitespace runs to one space. */
export function normalizeRoText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u015E\u015F\u0162\u0163]/g, (ch) => CEDILLA_TO_COMMA_BELOW[ch] ?? ch)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Canonical comparison key for names: duplicate checks cannot be bypassed with cedilla variants. */
export function roNameKey(value: string): string {
  return normalizeRoText(value).toLocaleLowerCase('ro-RO');
}

/** Length in Unicode code points (a diacritic counts as one character). */
export function codePointLength(value: string): number {
  return Array.from(value).length;
}
