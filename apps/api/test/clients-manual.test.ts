import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AnafLookupPort, AnafLookupResult } from '../src/modules/anaf/port';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';
import { bodyFromProposal, BUCHAREST_ADDRESS, clientsApi, CUI_BUCURESTI, CUI_CLUJ, roCompany } from './helpers/clients';
import { createFakeAnafLookup, foundFromFixture, type FakeAnafLookup } from './helpers/fake-anaf';

const FOUND_BUCURESTI = foundFromFixture('found-14399840-bucuresti.json');

describe('clients: ANAF-verified save and manual fallback (D-01, D-03)', () => {
  const results: Record<string, AnafLookupResult> = {};
  let fake: FakeAnafLookup;
  let ctx: TestApp;
  let owner: SeededOwner;
  let api: ReturnType<typeof clientsApi>;

  beforeAll(async () => {
    fake = createFakeAnafLookup(results);
    ctx = await buildTestApp({ anafLookup: fake });
    owner = await seedAndLogin(ctx.app, ctx.db);
    api = clientsApi(ctx.app, owner.accessToken);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`delete from clients`);
    for (const key of Object.keys(results)) delete results[key];
    fake.calls.length = 0;
    fake.lookups.length = 0;
  });

  const rowOf = async (id: string) => {
    const res = await ctx.db.execute<{
      name: string;
      street: string | null;
      anaf_verified_at: Date | null;
      vat_payer_checked_at: Date | null;
      anaf_snapshot: unknown;
      anaf_inactive: boolean | null;
    }>(sql`select name, street, anaf_verified_at, vat_payer_checked_at, anaf_snapshot, anaf_inactive from clients where id = ${id}`);
    return res.rows[0];
  };

  it('a found lookup marks the client verified: timestamps, raw snapshot, no warnings', async () => {
    results[CUI_BUCURESTI] = FOUND_BUCURESTI;
    const res = await api.create(bodyFromProposal(CUI_BUCURESTI, FOUND_BUCURESTI.company, { anafVerified: true }));
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.anafVerifiedAt).not.toBeNull();
    expect(body.vatPayerCheckedAt).not.toBeNull();
    expect(body.warnings).toEqual([]);
    expect(fake.calls).toEqual([CUI_BUCURESTI]);
    expect(fake.lookups[0]?.onDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const row = await rowOf(body.id);
    expect(row?.anaf_snapshot).toEqual(FOUND_BUCURESTI.raw);
    expect(row?.anaf_inactive).toBe(false);
  });

  it('keeps the owner\'s values, not ANAF\'s, and warns differs_from_anaf', async () => {
    results[CUI_BUCURESTI] = FOUND_BUCURESTI;
    const res = await api.create(
      bodyFromProposal(CUI_BUCURESTI, FOUND_BUCURESTI.company, {
        anafVerified: true,
        name: 'Numele Ales de Mine SRL',
        address: { ...BUCHAREST_ADDRESS, street: 'Strada Mea' },
      }),
    );
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.name).toBe('Numele Ales de Mine SRL');
    expect(body.address).toMatchObject({ street: 'Strada Mea', sector: 2 });
    expect(body.anafVerifiedAt).not.toBeNull();
    expect(body.warnings).toEqual(['differs_from_anaf']);
    const row = await rowOf(body.id);
    expect(row?.name).toBe('Numele Ales de Mine SRL');
    expect(row?.street).toBe('Strada Mea');
  });

  it.each([
    ['not_found', { status: 'not_found' } as AnafLookupResult],
    ['unavailable', { status: 'unavailable', reason: 'network' } as AnafLookupResult],
    ['invalid_input', { status: 'invalid_input' } as AnafLookupResult],
  ])('a %s lookup still saves the client, unverified, with the warning (D-03)', async (_label, result) => {
    results[CUI_BUCURESTI] = result;
    const res = await api.create(roCompany({ anafVerified: true }));
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject({ anafVerifiedAt: null, vatPayerCheckedAt: null, warnings: ['not_verified_at_anaf'] });
    expect(fake.calls).toEqual([CUI_BUCURESTI]);
    const row = await rowOf(body.id);
    expect(row?.anaf_snapshot).toBeNull();
    expect(row?.anaf_verified_at).toBeNull();
  });

  it('an inactive taxpayer is saved with the anaf_inactive warning, also on a later read', async () => {
    results[CUI_BUCURESTI] = { ...FOUND_BUCURESTI, company: { ...FOUND_BUCURESTI.company, inactive: true } };
    const res = await api.create(bodyFromProposal(CUI_BUCURESTI, FOUND_BUCURESTI.company, { anafVerified: true }));
    expect(res.statusCode).toBe(201);
    expect(res.json().warnings).toContain('anaf_inactive');
    const get = await api.get(res.json().id);
    expect(get.json().warnings).toEqual(['anaf_inactive']);
  });

  it('without anafVerified (absent or false) ANAF is never called', async () => {
    results[CUI_BUCURESTI] = FOUND_BUCURESTI;
    const a = await api.create(roCompany());
    const b = await api.create(roCompany({ cui: CUI_CLUJ, anafVerified: false }));
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    expect(a.json().anafVerifiedAt).toBeNull();
    expect(b.json().warnings).toEqual(['not_verified_at_anaf']);
    expect(fake.calls).toEqual([]);
  });

  it.each([
    ['an individual', { clientType: 'individual', name: 'Ion', address: BUCHAREST_ADDRESS, anafVerified: true }],
    ['a foreign client', { clientType: 'foreign', name: 'Acme', address: { country: 'DE', city: 'Berlin' }, anafVerified: true }],
    ['a company that claims its own verification time', roCompany({ anafVerifiedAt: '2026-01-01T00:00:00.000Z' })],
    ['a company that supplies its own snapshot', roCompany({ anafSnapshot: { found: [] } })],
  ])('400 and zero ANAF calls for %s', async (_label, payload) => {
    const res = await api.create(payload);
    expect(res.statusCode).toBe(400);
    expect(fake.calls).toEqual([]);
    const count = await ctx.db.execute<{ n: string }>(sql`select count(*)::text as n from clients`);
    expect(count.rows[0]?.n).toBe('0');
  });

  it('PATCH with anafVerified on an individual is a 400 and sends nothing to ANAF', async () => {
    const individual = (await api.create({ clientType: 'individual', name: 'Ion', address: BUCHAREST_ADDRESS })).json();
    const res = await api.patch(individual.id, { name: 'Ion P', anafVerified: true });
    expect(res.statusCode).toBe(400);
    expect(fake.calls).toEqual([]);
    expect((await api.get(individual.id)).json().name).toBe('Ion');
  });

  it('a failed verification on PATCH still saves the fields and keeps the earlier verification', async () => {
    results[CUI_BUCURESTI] = FOUND_BUCURESTI;
    const created = (await api.create(bodyFromProposal(CUI_BUCURESTI, FOUND_BUCURESTI.company, { anafVerified: true }))).json();
    results[CUI_BUCURESTI] = { status: 'unavailable', reason: 'timeout' };
    const res = await api.patch(created.id, { phone: '0722000111', anafVerified: true });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ phone: '0722000111', anafVerifiedAt: created.anafVerifiedAt, warnings: [] });
  });

  it('never calls ANAF while a database transaction is open (no I/O inside a transaction)', async () => {
    const idle: number[] = [];
    const holder: { app?: TestApp } = {};
    const probe: AnafLookupPort = {
      async lookup() {
        const r = await holder.app?.pool.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity where datname = current_database() and state like 'idle in transaction%'`,
        );
        idle.push(r?.rows[0]?.n ?? -1);
        return FOUND_BUCURESTI;
      },
    };
    const probeCtx = await buildTestApp({ anafLookup: probe });
    holder.app = probeCtx;
    try {
      const probeOwner = await seedAndLogin(probeCtx.app, probeCtx.db);
      const probeApi = clientsApi(probeCtx.app, probeOwner.accessToken);
      const created = await probeApi.create(bodyFromProposal(CUI_BUCURESTI, FOUND_BUCURESTI.company, { anafVerified: true }));
      expect(created.statusCode).toBe(201);
      const patched = await probeApi.patch(created.json().id, { phone: '0722000222', anafVerified: true });
      expect(patched.statusCode).toBe(200);
      const diffed = await probeApi.diff(created.json().id);
      expect(diffed.statusCode).toBe(200);
      expect(idle).toEqual([0, 0, 0]);
    } finally {
      await probeCtx.close();
    }
  });
});
