// RED stub: replaced in the GREEN commit.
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
export function diffClient(_current: ClientComparable, _proposed: ClientComparable): FieldChange[] {
  throw new Error('not implemented');
}
