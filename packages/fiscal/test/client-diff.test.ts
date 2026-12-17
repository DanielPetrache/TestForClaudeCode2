import { describe, expect, it } from 'vitest';
import { CLIENT_DIFF_FIELDS, diffClient } from '../src/client-diff';

describe('diffClient', () => {
  it('returns no change for identical clients', () => {
    const c = { name: 'ACME SRL', city: 'Cluj-Napoca', sector: null };
    expect(diffClient(c, { ...c })).toEqual([]);
  });

  it('ignores a cedilla-only difference in text', () => {
    expect(diffClient({ name: 'BUCURE\u0218TI SRL' }, { name: 'BUCURE\u015eTI SRL' })).toEqual([]);
  });

  it('treats null, undefined and empty string as equal', () => {
    expect(diffClient({ postalCode: '' }, { postalCode: null })).toEqual([]);
    expect(diffClient({ postalCode: undefined }, { postalCode: '' })).toEqual([]);
    expect(diffClient({}, { postalCode: null })).toEqual([]);
  });

  it('reports exactly the changed field', () => {
    expect(diffClient({ name: 'ACME', city: 'Cluj-Napoca' }, { name: 'ACME', city: 'Bucure\u015fti' })).toEqual([
      { field: 'city', from: 'Cluj-Napoca', to: 'Bucure\u0219ti' },
    ]);
  });

  it('compares booleans and numbers strictly', () => {
    expect(diffClient({ vatPayer: false, sector: 1 }, { vatPayer: true, sector: 1 })).toEqual([
      { field: 'vatPayer', from: false, to: true },
    ]);
    expect(diffClient({ sector: 1 }, { sector: 2 })).toEqual([{ field: 'sector', from: 1, to: 2 }]);
  });

  it('follows CLIENT_DIFF_FIELDS order', () => {
    const changes = diffClient(
      { street: 'A', name: 'X', city: 'C' },
      { street: 'B', name: 'Y', city: 'D' },
    );
    const order = changes.map((c) => c.field);
    expect(order).toEqual(CLIENT_DIFF_FIELDS.filter((f) => order.includes(f)));
    expect(order).toEqual(['name', 'city', 'street']);
  });
});
