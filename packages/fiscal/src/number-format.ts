function assertPositiveInteger(value: number, what: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError(`${what} must be a positive integer, got ${String(value)}`);
  }
}

/** Series prefix + one space + the number left-padded with zeros; never truncated (D-07). */
export function formatDocumentNumber(prefix: string, padWidth: number, n: number): string {
  assertPositiveInteger(padWidth, 'padWidth');
  assertPositiveInteger(n, 'document number');
  return `${prefix} ${String(n).padStart(padWidth, '0')}`;
}

/** Seed rule (D-06): the next number after the last issued one; 0 means a fresh series starting at 1. */
export function nextNumberFromLastIssued(lastIssued: number): number {
  if (!Number.isSafeInteger(lastIssued) || lastIssued < 0) {
    throw new RangeError(`lastIssued must be an integer >= 0, got ${String(lastIssued)}`);
  }
  return lastIssued + 1;
}
