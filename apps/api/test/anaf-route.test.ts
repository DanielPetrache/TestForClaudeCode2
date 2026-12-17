import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';
import { createFakeAnafLookup, foundFromFixture, type FakeAnafLookup } from './helpers/fake-anaf';
import type { AnafLookupResult } from '../src/modules/anaf/port';

const FROZEN_NOW = new Date('2026-12-17T10:00:00.000Z');
const UNKNOWN_VALID_CUI = '18547290';

const bucharest = foundFromFixture('found-14399840-bucuresti.json');

describe('GET /v1/anaf/company-lookup', () => {
  let ctx: TestApp;
  let owner: SeededOwner;
  let fake: FakeAnafLookup;

  async function auditCount(): Promise<number> {
    const result = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from audit_events`);
    return result.rows[0]!.n;
  }

  const lookup = (query: string, token: string | null = owner.accessToken) =>
    ctx.app.inject({
      method: 'GET',
      url: `/v1/anaf/company-lookup${query}`,
      ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    });

  const results: Record<string, AnafLookupResult> = {
    '14399840': bucharest,
    '5022670': { status: 'unavailable', reason: 'timeout' },
  };

  beforeAll(async () => {
    fake = createFakeAnafLookup(results);
    ctx = await buildTestApp({ anafLookup: fake, now: () => FROZEN_NOW });
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('returns found with the normalised proposal for RO14399840 and writes nothing', async () => {
    const before = await auditCount();
    fake.calls.length = 0;
    const res = await lookup('?cui=RO14399840');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('found');
    expect(body.warnings).toEqual([]);
    expect(body.company.name).toBe('DANTE INTERNATIONAL SA');
    expect(body.company.address.countyCode).toBe('B');
    expect(body.company.address.sector).toBe(6);
    expect(body.company.address.city).toBe('București');
    expect(body.company.registrationNumber).toBe('J2002000372404');
    expect(body.company.vatPayer).toBe(true);
    expect(fake.calls).toEqual(['14399840']);
    expect(fake.lookups[0]?.onDate).toBe('2026-12-17');
    expect(await auditCount()).toBe(before);
  });

  it('normalises " ro 14399840 " to the same call', async () => {
    fake.calls.length = 0;
    const res = await lookup(`?cui=${encodeURIComponent(' ro 14399840 ')}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('found');
    expect(fake.calls).toEqual(['14399840']);
  });

  it('never returns raw ANAF data or the internal checked timestamp', async () => {
    const res = await lookup('?cui=14399840');
    const text = res.body;
    expect(Object.keys(res.json()).sort()).toEqual(['company', 'status', 'warnings']);
    expect(text).not.toContain('organFiscalCompetent');
    expect(text).not.toContain('raw');
    expect(text).not.toContain('checkedAt');
  });

  it.each([
    ['a wrong check digit', '14399841'],
    ['a 13-digit CNP-like value', '1850101123456'],
    ['non-numeric text', 'abc'],
  ])('answers 400 validation_error for %s and sends nothing to ANAF', async (_label, cui) => {
    fake.calls.length = 0;
    const res = await lookup(`?cui=${cui}`);
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('validation_error');
    expect(fake.calls).toEqual([]);
  });

  it('answers 400 and sends nothing when cui is missing or empty', async () => {
    fake.calls.length = 0;
    expect((await lookup('')).statusCode).toBe(400);
    expect((await lookup('?cui=')).statusCode).toBe(400);
    expect(fake.calls).toEqual([]);
  });

  it('maps a port not_found to 200 {status: not_found, warnings: []}', async () => {
    const res = await lookup(`?cui=${UNKNOWN_VALID_CUI}`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'not_found', warnings: [] });
  });

  it('maps a port unavailable to 200 {status: unavailable, warnings: []} without the reason', async () => {
    const res = await lookup('?cui=5022670');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'unavailable', warnings: [] });
  });

  it('returns 401 without a token', async () => {
    const res = await lookup('?cui=14399840', null);
    expect(res.statusCode).toBe(401);
  });

  it('returns 429 after 30 lookups in a minute from one user', async () => {
    // The tests above already used part of the per-user budget; top up to exactly 30, then one more.
    const statuses: number[] = [];
    for (let i = 0; i < 40; i++) {
      const res = await lookup(`?cui=${UNKNOWN_VALID_CUI}`);
      statuses.push(res.statusCode);
      if (res.statusCode === 429) {
        expect(res.json().error).toBe('rate_limited');
        break;
      }
    }
    expect(statuses[statuses.length - 1]).toBe(429);
  });
});

describe('GET /v1/anaf/company-lookup - 30 per minute exactly', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp({ anafLookup: createFakeAnafLookup({}), now: () => FROZEN_NOW });
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('allows 30 and refuses the 31st', async () => {
    const call = () =>
      ctx.app.inject({
        method: 'GET',
        url: '/v1/anaf/company-lookup?cui=18547290',
        headers: { authorization: `Bearer ${owner.accessToken}` },
      });
    for (let i = 0; i < 30; i++) expect((await call()).statusCode).toBe(200);
    expect((await call()).statusCode).toBe(429);
  });
});
