import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';

/** Builds a valid RO IBAN from a 20-character BBAN by computing the mod-97 check digits. */
function makeRoIban(bban: string): string {
  const numeric = (value: string) =>
    value
      .split('')
      .map((ch) => (/[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch))
      .join('');
  const digits = numeric(`${bban}RO00`);
  let remainder = 0;
  for (const ch of digits) remainder = (remainder * 10 + Number(ch)) % 97;
  return `RO${String(98 - remainder).padStart(2, '0')}${bban}`;
}

const IBAN_A = 'RO49AAAA1B31007593840000';
const IBAN_B = makeRoIban('BTRL0000000000000002');
const IBAN_C = makeRoIban('BRDE0000000000000003');

describe('company bank accounts', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`delete from company_bank_accounts`);
  });

  const headers = (token = owner.accessToken) => ({ authorization: `Bearer ${token}` });
  const create = (payload: unknown, token = owner.accessToken) =>
    ctx.app.inject({ method: 'POST', url: '/v1/company/bank-accounts', headers: headers(token), payload: payload as object });
  const list = (query = '') =>
    ctx.app.inject({ method: 'GET', url: `/v1/company/bank-accounts${query}`, headers: headers() });
  const archive = (id: string, token = owner.accessToken) =>
    ctx.app.inject({ method: 'POST', url: `/v1/company/bank-accounts/${id}/archive`, headers: headers(token) });
  const patch = (id: string, payload: unknown, token = owner.accessToken) =>
    ctx.app.inject({
      method: 'PATCH',
      url: `/v1/company/bank-accounts/${id}`,
      headers: headers(token),
      payload: payload as object,
    });
  const auditActions = async (): Promise<string[]> => {
    const result = await ctx.db.execute<{ action: string }>(
      sql`select action from audit_events where action like 'company.bank_account.%' order by occurred_at, id`,
    );
    return result.rows.map((r) => r.action);
  };

  it('generated test IBANs are valid (guards the helper itself)', async () => {
    const ok = await create({ iban: IBAN_B });
    expect(ok.statusCode).toBe(201);
  });

  it('stores an IBAN in electronic format', async () => {
    const res = await create({ iban: 'RO49 AAAA 1B31 0075 9384 0000', bankName: 'Banca Test', currency: 'RON', isDefault: true });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.iban).toBe('RO49AAAA1B31007593840000');
    expect(body.bankName).toBe('Banca Test');
    expect(body.currency).toBe('RON');
    expect(body.isDefault).toBe(true);
    expect(body.archivedAt).toBeNull();
    const stored = await ctx.db.execute<{ iban: string }>(sql`select iban from company_bank_accounts`);
    expect(stored.rows[0]?.iban).toBe('RO49AAAA1B31007593840000');
  });

  it('rejects an IBAN with a changed last digit and a duplicate IBAN', async () => {
    const bad = await create({ iban: 'RO49 AAAA 1B31 0075 9384 0001' });
    expect(bad.statusCode).toBe(400);
    expect(JSON.stringify(bad.json().issues)).toContain('iban');
    const first = await create({ iban: IBAN_A });
    expect(first.statusCode).toBe(201);
    const dup = await create({ iban: 'ro49 aaaa 1b31 0075 9384 0000' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toBe('conflict');
  });

  it('keeps exactly one default: a new default replaces the old one', async () => {
    const a = await create({ iban: IBAN_A, isDefault: true });
    const b = await create({ iban: IBAN_B, isDefault: true });
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    const rows = (await list()).json() as Array<{ id: string; isDefault: boolean }>;
    expect(rows.filter((r) => r.isDefault).map((r) => r.id)).toEqual([b.json().id]);

    const promote = await patch(a.json().id, { isDefault: true });
    expect(promote.statusCode).toBe(200);
    const after = (await list()).json() as Array<{ id: string; isDefault: boolean }>;
    expect(after.filter((r) => r.isDefault).map((r) => r.id)).toEqual([a.json().id]);
  });

  it('archiving the default account clears its default flag and hides it from the default list', async () => {
    const a = await create({ iban: IBAN_A, isDefault: true });
    const c = await create({ iban: IBAN_C });
    const res = await archive(a.json().id);
    expect(res.statusCode).toBe(200);
    expect(res.json().isDefault).toBe(false);
    expect(res.json().archivedAt).not.toBeNull();

    const active = (await list()).json() as Array<{ id: string }>;
    expect(active.map((r) => r.id)).toEqual([c.json().id]);
    const all = (await list('?includeArchived=true')).json() as Array<{ id: string }>;
    expect(all.map((r) => r.id).sort()).toEqual([a.json().id, c.json().id].sort());
  });

  it('an archived account cannot be edited, and there is no DELETE route', async () => {
    const a = await create({ iban: IBAN_A });
    await archive(a.json().id);
    const edit = await patch(a.json().id, { bankName: 'New name' });
    expect(edit.statusCode).toBe(409);
    const del = await ctx.app.inject({ method: 'DELETE', url: `/v1/company/bank-accounts/${a.json().id}`, headers: headers() });
    expect(del.statusCode).toBe(404);
  });

  it('PATCH changes bank name and currency; unknown keys and an IBAN field are rejected', async () => {
    const a = await create({ iban: IBAN_A });
    const ok = await patch(a.json().id, { bankName: 'Banca Noua', currency: 'EUR' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().bankName).toBe('Banca Noua');
    expect(ok.json().currency).toBe('EUR');
    expect((await patch(a.json().id, { iban: IBAN_B })).statusCode).toBe(400);
    expect((await patch(a.json().id, { currency: 'eur' })).statusCode).toBe(400);
  });

  it("another tenant's account id is 404 for PATCH and archive", async () => {
    const a = await create({ iban: IBAN_A });
    const other = await createSecondTenant(ctx.db, ctx.app.deps.config);
    const patched = await patch(a.json().id, { bankName: 'hijack' }, other.accessToken);
    expect(patched.statusCode).toBe(404);
    const archived = await archive(a.json().id, other.accessToken);
    expect(archived.statusCode).toBe(404);
    const theirs = await ctx.app.inject({ method: 'GET', url: '/v1/company/bank-accounts', headers: headers(other.accessToken) });
    expect(theirs.json()).toEqual([]);
    const row = await ctx.db.execute<{ archived_at: string | null; bank_name: string | null }>(
      sql`select archived_at, bank_name from company_bank_accounts`,
    );
    expect(row.rows[0]?.archived_at).toBeNull();
    expect(row.rows[0]?.bank_name).toBeNull();
  });

  it('writes an audit row for create, update and archive', async () => {
    const before = (await auditActions()).length;
    const a = await create({ iban: IBAN_A });
    await patch(a.json().id, { bankName: 'Banca' });
    await archive(a.json().id);
    expect((await auditActions()).slice(before)).toEqual([
      'company.bank_account.created',
      'company.bank_account.updated',
      'company.bank_account.archived',
    ]);
  });
});
