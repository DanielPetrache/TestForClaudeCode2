import { normalizeRoText } from './ro-text';

export const CLIENT_DIFF_FIELDS = [
  'name',
  'registrationNumber',
  'vatPayer',
  'countyCode',
  'sector',
  'city',
  'street',
  'streetNumber',
  'addressDetails',
  'postalCode',
] as const;

export type ClientComparable = Partial<Record<(typeof CLIENT_DIFF_FIELDS)[number], string | number | boolean | null>>;

export interface FieldChange {
  field: (typeof CLIENT_DIFF_FIELDS)[number];
  from: unknown;
  to: unknown;
}

// null, undefined and empty/whitespace-only text are the same "no value"; text is compared in its
// canonical Romanian form so a cedilla-only difference is not a change.
function canonical(value: string | number | boolean | null | undefined): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const text = normalizeRoText(value);
    return text === '' ? null : text;
  }
  return value;
}

/** Fields that differ between the stored client and a proposed (e.g. ANAF) one, in CLIENT_DIFF_FIELDS order. */
export function diffClient(current: ClientComparable, proposed: ClientComparable): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of CLIENT_DIFF_FIELDS) {
    const from = canonical(current[field]);
    const to = canonical(proposed[field]);
    if (from !== to) changes.push({ field, from, to });
  }
  return changes;
}
