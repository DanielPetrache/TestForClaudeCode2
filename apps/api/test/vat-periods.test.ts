import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';

const TODAY = new Date('2026-12-15T10:00:00.000Z');

describe('company VAT status periods and regime read-back', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp({ now: () => TODAY });
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`delete from company_vat_periods`);
  });

  const headers = () => ({ authorization: `Bearer ${owner.accessToken}` });
  const list = () => ctx.app.inject({ method: 'GET', url: '/v1/company/vat-periods', headers: headers() });
  const create = (payload: unknown, token = owner.accessToken) =>
    ctx.app.inject({
      method: 'POST',
      url: '/v1/company/vat-periods',
      headers: { authorization: `Bearer ${token}` },
      payload: payload as object,
    });
  const status = (date?: string) =>
    ctx.app.inject({
      method: 'GET',
      url: `/v1/company/vat-status${date === undefined ? '' : `?date=${date}`}`,
      headers: headers(),
    });
  const auditActions = async (): Promise<string[]> => {
    const result = await ctx.db.execute<{ action: string }>(
      sql`select action from audit_events where action like 'company.vat_period.%' order by occurred_at, id`,
    );
    return result.rows.map((r) => r.action);
  };
  const rowCount = async (): Promise<number> => {
    const result = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from company_vat_periods`);
    return result.rows[0]?.n ?? 0;
  };

  const seedTwoPeriods = async () => {
    const first = await create({ validFrom: '2024-01-01', status: 'non_payer' });
    const second = await create({ validFrom: '2027-01-01', status: 'payer', vatNumber: 'RO14399840' });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    return { first: first.json(), second: second.json() };
  };

  it('invents no regime: a fresh seed has no period and reports no_regime_on_date', async () => {
    const res = await list();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
    const regime = await status('2026-12-15');
    expect(regime.statusCode).toBe(404);
    expect(regime.json().error).toBe('no_regime_on_date');
  });

  it('PUT /v1/company does not create a VAT period', async () => {
    const put = await ctx.app.inject({
      method: 'PUT',
      url: '/v1/company',
      headers: headers(),
      payload: {
        legalName: 'Popescu Ion PFA',
        fiscalCode: '14399840',
        address: { country: 'RO', countyCode: 'CJ', city: 'Cluj-Napoca' },
      },
    });
    expect(put.statusCode).toBe(200);
    expect(await rowCount()).toBe(0);
    expect((await status('2026-12-15')).statusCode).toBe(404);
  });

  it('reads the regime back on each side of the 2024-01-01 and 2027-01-01 boundaries', async () => {
    await seedTwoPeriods();
    const day = async (date: string) => status(date);

    expect((await day('2023-12-31')).statusCode).toBe(404);
    const start = await day('2024-01-01');
    expect(start.statusCode).toBe(200);
    expect(start.json()).toEqual({ validFrom: '2024-01-01', status: 'non_payer', vatNumber: null });
    expect((await day('2026-12-31')).json().status).toBe('non_payer');
    const payer = await day('2027-01-01');
    expect(payer.json()).toEqual({ validFrom: '2027-01-01', status: 'payer', vatNumber: 'RO14399840' });
  });

  it('lists periods ordered by validFrom', async () => {
    await create({ validFrom: '2027-01-01', status: 'payer', vatNumber: 'RO14399840' });
    await create({ validFrom: '2024-01-01', status: 'non_payer' });
    const rows = (await list()).json() as Array<{ validFrom: string }>;
    expect(rows.map((r) => r.validFrom)).toEqual(['2024-01-01', '2027-01-01']);
  });

  it('without a date the regime is read for today in Europe/Bucharest; an impossible date is 400', async () => {
    await seedTwoPeriods();
    const today = await status();
    expect(today.statusCode).toBe(200);
    expect(today.json().status).toBe('non_payer');
    expect((await status('2026-13-01')).statusCode).toBe(400);
  });

  it('rejects a duplicate validFrom with 409 conflict', async () => {
    await create({ validFrom: '2024-01-01', status: 'non_payer' });
    const dup = await create({ validFrom: '2024-01-01', status: 'non_payer' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toBe('conflict');
    expect(await rowCount()).toBe(1);
  });

  it('validates the VAT number against the status', async () => {
    expect((await create({ validFrom: '2024-01-01', status: 'payer' })).statusCode).toBe(400);
    expect((await create({ validFrom: '2024-01-01', status: 'payer', vatNumber: 'RO14399841' })).statusCode).toBe(400);
    expect((await create({ validFrom: '2024-01-01', status: 'non_payer', vatNumber: 'RO14399840' })).statusCode).toBe(400);
    expect((await create({ validFrom: '2024-01-01', status: 'non_payer', extra: 1 })).statusCode).toBe(400);
    expect(await rowCount()).toBe(0);
    const ok = await create({ validFrom: '2024-01-01', status: 'payer', vatNumber: 'ro14399840' });
    expect(ok.statusCode).toBe(201);
    expect(ok.json().vatNumber).toBe('RO14399840');
  });

  it('PATCH and DELETE work and every mutation is audited', async () => {
    const auditBefore = (await auditActions()).length;
    const { second } = await seedTwoPeriods();
    const patched = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${second.id}`,
      headers: headers(),
      payload: { validFrom: '2027-02-01', note: 'registered later' },
    });
    expect(patched.statusCode).toBe(200);
    expect(patched.json().validFrom).toBe('2027-02-01');
    expect(patched.json().note).toBe('registered later');
    expect((await status('2027-01-01')).json().status).toBe('non_payer');

    const demote = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${second.id}`,
      headers: headers(),
      payload: { status: 'non_payer' },
    });
    expect(demote.statusCode).toBe(400);

    const removed = await ctx.app.inject({ method: 'DELETE', url: `/v1/company/vat-periods/${second.id}`, headers: headers() });
    expect(removed.statusCode).toBe(204);
    expect(await rowCount()).toBe(1);
    expect((await auditActions()).slice(auditBefore)).toEqual([
      'company.vat_period.created',
      'company.vat_period.created',
      'company.vat_period.updated',
      'company.vat_period.deleted',
    ]);
  });

  it("another tenant's period id is 404 for PATCH and DELETE", async () => {
    const { first } = await seedTwoPeriods();
    const second = await createSecondTenant(ctx.db, ctx.app.deps.config);
    const patch = await ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/vat-periods/${first.id}`,
      headers: { authorization: `Bearer ${second.accessToken}` },
      payload: { note: 'hijack' },
    });
    expect(patch.statusCode).toBe(404);
    const del = await ctx.app.inject({
      method: 'DELETE',
      url: `/v1/company/vat-periods/${first.id}`,
      headers: { authorization: `Bearer ${second.accessToken}` },
    });
    expect(del.statusCode).toBe(404);
    expect(await rowCount()).toBe(2);
    const theirList = await ctx.app.inject({
      method: 'GET',
      url: '/v1/company/vat-periods',
      headers: { authorization: `Bearer ${second.accessToken}` },
    });
    expect(theirList.json()).toEqual([]);
  });
});
