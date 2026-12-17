import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AnafLookupResult } from '../src/modules/anaf/port';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';
import { bodyFromProposal, BUCHAREST_ADDRESS, clientsApi, CUI_BUCURESTI, CUI_CLUJ } from './helpers/clients';
import { createFakeAnafLookup, foundFromFixture, type FakeAnafLookup } from './helpers/fake-anaf';

const FOUND_BUCURESTI = foundFromFixture('found-14399840-bucuresti.json');
const FOUND_CLUJ = foundFromFixture('found-5022670-cluj.json');

/** The same company after ANAF changed its street. */
const withStreet = (street: string): AnafLookupResult => ({
  ...FOUND_BUCURESTI,
  company: { ...FOUND_BUCURESTI.company, address: { ...FOUND_BUCURESTI.company.address, street } },
});

describe('clients: anaf-diff and field-scoped apply (D-02)', () => {
  const results: Record<string, AnafLookupResult> = {};
  const clock = { now: new Date('2026-12-17T10:00:00.000Z') };
  let fake: FakeAnafLookup;
  let ctx: TestApp;
  let owner: SeededOwner;
  let api: ReturnType<typeof clientsApi>;

  beforeAll(async () => {
    fake = createFakeAnafLookup(results);
    ctx = await buildTestApp({ anafLookup: fake, now: () => clock.now });
    owner = await seedAndLogin(ctx.app, ctx.db);
    api = clientsApi(ctx.app, owner.accessToken);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`delete from clients`);
    for (const key of Object.keys(results)) delete results[key];
    clock.now = new Date('2026-12-17T10:00:00.000Z');
    fake.calls.length = 0;
    fake.lookups.length = 0;
  });

  const createVerified = async (): Promise<{ id: string; anafVerifiedAt: string }> => {
    results[CUI_BUCURESTI] = FOUND_BUCURESTI;
    const res = await api.create(bodyFromProposal(CUI_BUCURESTI, FOUND_BUCURESTI.company, { anafVerified: true }));
    expect(res.statusCode).toBe(201);
    fake.calls.length = 0;
    return res.json();
  };

  const rowJson = async (id: string): Promise<string> => {
    const res = await ctx.db.execute<{ j: string }>(sql`select row_to_json(c)::text as j from clients c where id = ${id}`);
    return res.rows[0]?.j ?? '';
  };
  const auditCount = async (): Promise<number> => {
    const res = await ctx.db.execute<{ n: string }>(sql`select count(*)::text as n from audit_events`);
    return Number(res.rows[0]?.n);
  };

  it('returns current, proposed and the changed fields after ANAF changed the street', async () => {
    const client = await createVerified();
    results[CUI_BUCURESTI] = withStreet('Strada Noua');
    const res = await api.diff(client.id);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('found');
    expect(body.changes).toEqual([{ field: 'street', from: 'Șos. Virtuții', to: 'Strada Noua' }]);
    expect(body.current).toMatchObject({ name: 'DANTE INTERNATIONAL SA', street: 'Șos. Virtuții', sector: 6 });
    expect(body.proposed).toMatchObject({ name: 'DANTE INTERNATIONAL SA', street: 'Strada Noua', sector: 6 });
    expect(body.warnings).toEqual([]);
    expect(fake.calls).toEqual([CUI_BUCURESTI]);
  });

  it('an unchanged company has an empty changes list', async () => {
    const client = await createVerified();
    const res = await api.diff(client.id);
    expect(res.json()).toMatchObject({ status: 'found', changes: [] });
  });

  it('writes nothing: three calls leave the row (updated_at included) and the audit trail identical', async () => {
    const client = await createVerified();
    results[CUI_BUCURESTI] = withStreet('Strada Noua');
    const rowBefore = await rowJson(client.id);
    const auditBefore = await auditCount();
    clock.now = new Date('2026-12-20T10:00:00.000Z');
    for (let i = 0; i < 3; i++) expect((await api.diff(client.id)).statusCode).toBe(200);
    expect(await rowJson(client.id)).toBe(rowBefore);
    expect(await auditCount()).toBe(auditBefore);
  });

  it('is a 400 anaf_not_applicable for an individual or a foreign client, with zero ANAF calls', async () => {
    const individual = (await api.create({ clientType: 'individual', name: 'Ion', address: BUCHAREST_ADDRESS })).json();
    const foreign = (await api.create({ clientType: 'foreign', name: 'Acme', address: { country: 'DE', city: 'Berlin' } })).json();
    for (const id of [individual.id, foreign.id]) {
      const res = await api.diff(id);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('validation_error');
      expect(JSON.stringify(res.json().issues)).toContain('anaf_not_applicable');
    }
    expect(fake.calls).toEqual([]);
  });

  it('answers 200 with only a status when ANAF is unavailable or does not know the CUI, and writes nothing', async () => {
    const client = await createVerified();
    const rowBefore = await rowJson(client.id);
    results[CUI_BUCURESTI] = { status: 'unavailable', reason: 'timeout' };
    const unavailable = await api.diff(client.id);
    expect(unavailable.statusCode).toBe(200);
    expect(unavailable.json()).toMatchObject({ status: 'unavailable', changes: [] });
    expect(unavailable.json().proposed).toBeUndefined();
    results[CUI_BUCURESTI] = { status: 'not_found' };
    expect((await api.diff(client.id)).json().status).toBe('not_found');
    expect(await rowJson(client.id)).toBe(rowBefore);
  });

  it('applying a chosen field through PATCH changes only that field and advances the verification', async () => {
    const client = await createVerified();
    results[CUI_BUCURESTI] = withStreet('Strada Noua');
    const before = JSON.parse(await rowJson(client.id)) as Record<string, unknown>;
    clock.now = new Date('2026-12-20T10:00:00.000Z');
    const res = await api.patch(client.id, { street: 'Strada Noua', anafVerified: true });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.address.street).toBe('Strada Noua');
    expect(body.anafVerifiedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(body.anafVerifiedAt).not.toBe(client.anafVerifiedAt);
    expect(body.warnings).toEqual([]);

    const after = JSON.parse(await rowJson(client.id)) as Record<string, unknown>;
    const changed = Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k])).sort();
    expect(changed).toEqual(['anaf_snapshot', 'anaf_verified_at', 'street', 'updated_at', 'vat_payer_checked_at']);
  });

  it('PATCH of another field never takes a value from ANAF', async () => {
    const client = await createVerified();
    results[CUI_BUCURESTI] = withStreet('Strada Noua');
    const res = await api.patch(client.id, { phone: '0722000333', anafVerified: true });
    expect(res.statusCode).toBe(200);
    expect(res.json().address.street).toBe('Șos. Virtuții');
    expect(res.json().warnings).toEqual(['differs_from_anaf']);
  });

  it('changing the cui without anafVerified clears the verification and brings the warning back', async () => {
    const client = await createVerified();
    const res = await api.patch(client.id, { cui: CUI_CLUJ });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ cui: CUI_CLUJ, anafVerifiedAt: null, vatPayerCheckedAt: null, warnings: ['not_verified_at_anaf'] });
    const row = await ctx.db.execute<{ anaf_snapshot: unknown; anaf_inactive: boolean | null }>(
      sql`select anaf_snapshot, anaf_inactive from clients where id = ${client.id}`,
    );
    expect(row.rows[0]).toEqual({ anaf_snapshot: null, anaf_inactive: null });
    expect(fake.calls).toEqual([]);
  });

  it('changing the cui together with anafVerified verifies the new cui', async () => {
    const client = await createVerified();
    results[CUI_CLUJ] = FOUND_CLUJ;
    const res = await api.patch(client.id, { cui: CUI_CLUJ, anafVerified: true });
    expect(res.statusCode).toBe(200);
    expect(res.json().anafVerifiedAt).not.toBeNull();
    expect(fake.calls).toEqual([CUI_CLUJ]);
    const row = await ctx.db.execute<{ anaf_snapshot: unknown }>(sql`select anaf_snapshot from clients where id = ${client.id}`);
    expect(row.rows[0]?.anaf_snapshot).toEqual(FOUND_CLUJ.raw);
  });

  it('a manual edit after verification keeps anafVerifiedAt and the diff shows the drift', async () => {
    const client = await createVerified();
    const edited = await api.patch(client.id, { street: 'Strada Mea' });
    expect(edited.json().anafVerifiedAt).toBe(client.anafVerifiedAt);
    const diff = (await api.diff(client.id)).json();
    expect(diff.changes).toEqual([{ field: 'street', from: 'Strada Mea', to: 'Șos. Virtuții' }]);
  });
});
