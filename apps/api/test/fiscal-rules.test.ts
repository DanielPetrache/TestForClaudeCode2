import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadFiscalParameter, loadVatRates } from '../src/modules/fiscal-rules/repo';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';

describe('dated fiscal rules: VAT rates and parameters', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp({ now: () => new Date('2026-12-15T10:00:00.000Z') });
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const rates = (date?: string) =>
    ctx.app.inject({
      method: 'GET',
      url: `/v1/fiscal/vat-rates${date === undefined ? '' : `?date=${date}`}`,
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });

  it('on 2025-07-31 the standard rate is 19.00 and the reduced rate 9.00; zero and exempt are 0.00', async () => {
    const res = await rates('2025-07-31');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ date: '2025-07-31', standard: '19.00', reduced: '9.00', zero: '0.00', exempt: '0.00' });
  });

  it('on 2025-08-01 the standard rate is 21.00 and the reduced rate 11.00', async () => {
    const res = await rates('2025-08-01');
    expect(res.json()).toEqual({ date: '2025-08-01', standard: '21.00', reduced: '11.00', zero: '0.00', exempt: '0.00' });
  });

  it('before the first dated row standard and reduced are null; without a date today is used', async () => {
    const before = await rates('2024-12-31');
    expect(before.json()).toEqual({ date: '2024-12-31', standard: null, reduced: null, zero: '0.00', exempt: '0.00' });
    const today = await rates();
    expect(today.json().date).toBe('2026-12-15');
    expect(today.json().standard).toBe('21.00');
  });

  it('rejects an impossible date and requires a token', async () => {
    expect((await rates('2025-02-30')).statusCode).toBe(400);
    const anon = await ctx.app.inject({ method: 'GET', url: '/v1/fiscal/vat-rates' });
    expect(anon.statusCode).toBe(401);
  });

  it('loadVatRates returns the four seeded rows', async () => {
    const rows = await loadVatRates(ctx.db);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => `${r.category}:${r.validFrom}:${r.rate}`).sort()).toEqual([
      'reduced:2025-01-01:9.00',
      'reduced:2025-08-01:11.00',
      'standard:2025-01-01:19.00',
      'standard:2025-08-01:21.00',
    ]);
  });

  it('loadFiscalParameter resolves the VAT exemption threshold around 2025-09-01', async () => {
    expect(await loadFiscalParameter(ctx.db, 'vat_exemption_threshold', '2025-08-31')).toBe('300000.00');
    expect(await loadFiscalParameter(ctx.db, 'vat_exemption_threshold', '2025-09-01')).toBe('395000.00');
    expect(await loadFiscalParameter(ctx.db, 'vat_exemption_threshold', '2024-12-31')).toBeNull();
    expect(await loadFiscalParameter(ctx.db, 'no_such_key', '2026-01-01')).toBeNull();
  });
});
