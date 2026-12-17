import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';

describe('fiscal_lock_date guards VAT status history', () => {
  let ctx: TestApp;
  let owner: SeededOwner;
  let firstId: string;
  let laterId: string;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const headers = () => ({ authorization: `Bearer ${owner.accessToken}` });
  const create = (payload: unknown) =>
    ctx.app.inject({ method: 'POST', url: '/v1/company/vat-periods', headers: headers(), payload: payload as object });
  const snapshot = async (): Promise<string> => {
    const result = await ctx.db.execute(sql`select id, valid_from, status, vat_number, note from company_vat_periods order by valid_from`);
    return JSON.stringify(result.rows);
  };

  beforeEach(async () => {
    await ctx.db.execute(sql`update companies set fiscal_lock_date = null`);
    await ctx.db.execute(sql`delete from company_vat_periods`);
    const first = await create({ validFrom: '2024-01-01', status: 'non_payer' });
    const later = await create({ validFrom: '2026-09-01', status: 'payer', vatNumber: 'RO14399840' });
    firstId = first.json().id;
    laterId = later.json().id;
    await ctx.db.execute(sql`update companies set fiscal_lock_date = '2026-06-30' where id = ${owner.companyId}`);
  });

  it('refuses an insert on the lock date and accepts the next day', async () => {
    const before = await snapshot();
    const onLock = await create({ validFrom: '2026-06-30', status: 'non_payer' });
    expect(onLock.statusCode).toBe(409);
    expect(onLock.json().error).toBe('fiscal_lock');
    expect(await snapshot()).toBe(before);

    const before2 = await create({ validFrom: '2026-01-01', status: 'non_payer' });
    expect(before2.statusCode).toBe(409);
    expect(before2.json().error).toBe('fiscal_lock');

    const next = await create({ validFrom: '2026-07-01', status: 'non_payer' });
    expect(next.statusCode).toBe(201);
  });

  it('refuses PATCH and DELETE of a period at or before the lock date', async () => {
    const before = await snapshot();
    const patch = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${firstId}`,
      headers: headers(),
      payload: { note: 'rewrite history' },
    });
    expect(patch.statusCode).toBe(409);
    expect(patch.json().error).toBe('fiscal_lock');
    const del = await ctx.app.inject({ method: 'DELETE', url: `/v1/company/vat-periods/${firstId}`, headers: headers() });
    expect(del.statusCode).toBe(409);
    expect(del.json().error).toBe('fiscal_lock');
    expect(await snapshot()).toBe(before);
  });

  it('refuses to move a later period to a date at or before the lock date', async () => {
    const before = await snapshot();
    const move = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${laterId}`,
      headers: headers(),
      payload: { validFrom: '2026-06-01' },
    });
    expect(move.statusCode).toBe(409);
    expect(move.json().error).toBe('fiscal_lock');
    expect(await snapshot()).toBe(before);

    const moveOk = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${laterId}`,
      headers: headers(),
      payload: { validFrom: '2026-10-01' },
    });
    expect(moveOk.statusCode).toBe(200);
    const delOk = await ctx.app.inject({ method: 'DELETE', url: `/v1/company/vat-periods/${laterId}`, headers: headers() });
    expect(delOk.statusCode).toBe(204);
  });

  it('with no lock date nothing is refused', async () => {
    await ctx.db.execute(sql`update companies set fiscal_lock_date = null`);
    const patch = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${firstId}`,
      headers: headers(),
      payload: { note: 'allowed' },
    });
    expect(patch.statusCode).toBe(200);
  });

  it('a concurrent lock set and insert cannot both succeed on the same side of the lock', async () => {
    // The guard locks the company row (SELECT ... FOR UPDATE), so a transaction that already holds
    // that row lock makes the insert wait until it commits, and the insert then sees the new lock date.
    const client = await ctx.pool.connect();
    try {
      await client.query('begin');
      await client.query(`update companies set fiscal_lock_date = '2026-12-31' where id = $1`, [owner.companyId]);
      const pending = create({ validFrom: '2026-12-15', status: 'non_payer' });
      await new Promise((resolve) => setTimeout(resolve, 300));
      await client.query('commit');
      const res = await pending;
      expect(res.statusCode).toBe(409);
      expect(res.json().error).toBe('fiscal_lock');
    } finally {
      client.release();
    }
  });
});
