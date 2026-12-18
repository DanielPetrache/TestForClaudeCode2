import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allocateNumber } from '../src/modules/numbering/allocate';
import type { CompanyContext } from '../src/platform/auth/context';
import { buildTestApp, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';

/** Thin wrappers over app.inject for the series routes. */
function seriesApi(app: FastifyInstance, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  return {
    create: (payload: unknown) => app.inject({ method: 'POST', url: '/v1/series', headers, payload: payload as object }),
    get: (id: string) => app.inject({ method: 'GET', url: `/v1/series/${id}`, headers }),
    list: (query = '') => app.inject({ method: 'GET', url: `/v1/series${query}`, headers }),
    patch: (id: string, payload: unknown) =>
      app.inject({ method: 'PATCH', url: `/v1/series/${id}`, headers, payload: payload as object }),
    next: (id: string) => app.inject({ method: 'GET', url: `/v1/series/${id}/next`, headers }),
    archive: (id: string) => app.inject({ method: 'POST', url: `/v1/series/${id}/archive`, headers }),
  };
}

const body = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  documentType: 'invoice',
  prefix: 'abc',
  padWidth: 4,
  lastIssuedNumber: 42,
  ...overrides,
});

describe('numbering series seeded from SmartBill (BASE-05)', () => {
  let ctx: TestApp;
  let owner: SeededOwner;
  let api: ReturnType<typeof seriesApi>;
  let other: ReturnType<typeof seriesApi>;
  let otherCtx: CompanyContext;
  let ownerCtx: CompanyContext;
  // Each test uses its own prefix so no test depends on the rows of another.
  let counter = 0;
  const prefix = () => `T${(counter += 1)}`;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
    api = seriesApi(ctx.app, owner.accessToken);
    ownerCtx = { userId: owner.userId, companyId: owner.companyId };
    const second = await createSecondTenant(ctx.db, ctx.app.deps.config);
    other = seriesApi(ctx.app, second.accessToken);
    otherCtx = { userId: second.userId, companyId: second.companyId };
  });

  afterAll(async () => {
    await ctx.close();
  });

  const allocate = (seriesId: string, as: CompanyContext = ownerCtx) =>
    ctx.db.transaction((tx) => allocateNumber(tx, as, seriesId));
  const row = async (id: string) => {
    const res = await ctx.db.execute<{ prefix: string; pad_width: number; initial_next_number: number; next_number: number }>(
      sql`select prefix, pad_width, initial_next_number, next_number from numbering_series where id = ${id}`,
    );
    return res.rows[0];
  };
  const auditActions = async (entityId: string): Promise<string[]> => {
    const res = await ctx.db.execute<{ action: string }>(
      sql`select action from audit_events where entity_id = ${entityId} order by occurred_at, id`,
    );
    return res.rows.map((r) => r.action);
  };

  describe('create and preview (D-05, D-06, D-07)', () => {
    it('SmartBill last issued 42 gives the next number 43 and the preview "ABC 0043"', async () => {
      const res = await api.create(body());
      expect(res.statusCode).toBe(201);
      const created = res.json();
      expect(created).toMatchObject({
        documentType: 'invoice',
        prefix: 'ABC',
        padWidth: 4,
        initialNextNumber: 43,
        nextNumber: 43,
        nextNumberPreview: 'ABC 0043',
        archivedAt: null,
      });
      expect(await auditActions(created.id)).toEqual(['series.created']);
      expect((await api.get(created.id)).json()).toEqual(created);
    });

    it('lastIssuedNumber 0 on a new prefix previews "NEW 0001"', async () => {
      const res = await api.create(body({ prefix: 'new', lastIssuedNumber: 0 }));
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ initialNextNumber: 1, nextNumber: 1, nextNumberPreview: 'NEW 0001' });
    });

    it('defaults the pad width to 4 and never truncates a number wider than the pad', async () => {
      const defaulted = await api.create({ documentType: 'proforma', prefix: 'PF', lastIssuedNumber: 9 });
      expect(defaulted.statusCode).toBe(201);
      expect(defaulted.json()).toMatchObject({ documentType: 'proforma', padWidth: 4, nextNumberPreview: 'PF 0010' });
      const wide = await api.create(body({ prefix: 'WID', padWidth: 2, lastIssuedNumber: 99 }));
      expect(wide.json().nextNumberPreview).toBe('WID 100');
    });

    it('GET /series/:id/next returns the next number and changes nothing when called twice', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      const before = await row(created.id);
      const a = await api.next(created.id);
      const b = await api.next(created.id);
      expect(a.statusCode).toBe(200);
      expect(a.json()).toEqual({ nextNumber: 43, formatted: `${created.prefix} 0043` });
      expect(b.json()).toEqual(a.json());
      expect(await row(created.id)).toEqual(before);
      expect(await auditActions(created.id)).toEqual(['series.created']);
    });

    it('lists the series of the company, archived ones only with includeArchived=true', async () => {
      const mine = (await api.create(body({ prefix: prefix() }))).json();
      const gone = (await api.create(body({ prefix: prefix() }))).json();
      expect((await api.archive(gone.id)).statusCode).toBe(200);
      const ids = ((await api.list()).json() as Array<{ id: string }>).map((s) => s.id);
      expect(ids).toContain(mine.id);
      expect(ids).not.toContain(gone.id);
      const all = ((await api.list('?includeArchived=true')).json() as Array<{ id: string }>).map((s) => s.id);
      expect(all).toContain(gone.id);
    });
  });

  describe('rejections', () => {
    it('rejects a document type other than invoice or proforma', async () => {
      expect((await api.create(body({ documentType: 'receipt', prefix: prefix() }))).statusCode).toBe(400);
    });

    it.each(['AB-1', 'ABCDEFGHIJK', '', 'A B', 'ăbc'])('rejects the prefix %j', async (p) => {
      expect((await api.create(body({ prefix: p }))).statusCode).toBe(400);
    });

    it('accepts a prefix of exactly 10 characters, trimmed and upper-cased', async () => {
      const res = await api.create(body({ prefix: '  abcde12345 ' }));
      expect(res.statusCode).toBe(201);
      expect(res.json().prefix).toBe('ABCDE12345');
    });

    it.each([0, 11, 1.5, '4'])('rejects the pad width %j', async (padWidth) => {
      expect((await api.create(body({ prefix: prefix(), padWidth }))).statusCode).toBe(400);
    });

    it.each([-1, 1.5, '42', 2147483647])('rejects the last issued number %j', async (lastIssuedNumber) => {
      expect((await api.create(body({ prefix: prefix(), lastIssuedNumber }))).statusCode).toBe(400);
    });

    it('accepts 2147483646, the largest seed that still fits the counter', async () => {
      const res = await api.create(body({ prefix: prefix(), lastIssuedNumber: 2147483646 }));
      expect(res.statusCode).toBe(201);
      expect(res.json().nextNumber).toBe(2147483647);
    });

    it('rejects a body that sets the counter directly (strict), on POST and PATCH', async () => {
      expect((await api.create(body({ prefix: prefix(), nextNumber: 100 }))).statusCode).toBe(400);
      expect((await api.create(body({ prefix: prefix(), initialNextNumber: 100 }))).statusCode).toBe(400);
      const created = (await api.create(body({ prefix: prefix() }))).json();
      expect((await api.patch(created.id, { nextNumber: 100 })).statusCode).toBe(400);
      expect((await api.patch(created.id, { initialNextNumber: 100 })).statusCode).toBe(400);
      expect((await api.patch(created.id, { documentType: 'proforma' })).statusCode).toBe(400);
      expect((await api.patch(created.id, {})).statusCode).toBe(400);
      expect(await row(created.id)).toMatchObject({ initial_next_number: 43, next_number: 43 });
    });

    it('a duplicate prefix in the same company is 409, in another company it is 201, and archiving keeps it reserved', async () => {
      const p = prefix();
      const first = await api.create(body({ prefix: p }));
      expect(first.statusCode).toBe(201);
      const dup = await api.create(body({ prefix: p.toLowerCase(), documentType: 'proforma' }));
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error).toBe('conflict');
      expect((await other.create(body({ prefix: p }))).statusCode).toBe(201);
      expect((await api.archive(first.json().id)).statusCode).toBe(200);
      expect((await api.create(body({ prefix: p }))).statusCode).toBe(409);
    });
  });

  describe('editing is possible until the first allocation (D-06)', () => {
    it('PATCH before any allocation re-seeds both counters: lastIssuedNumber 99 previews "ABC 0100"', async () => {
      const p = prefix();
      const created = (await api.create(body({ prefix: p }))).json();
      const res = await api.patch(created.id, { lastIssuedNumber: 99 });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ initialNextNumber: 100, nextNumber: 100, nextNumberPreview: `${p} 0100` });
      const renamed = await api.patch(created.id, { prefix: `${p}x`, padWidth: 6 });
      expect(renamed.json()).toMatchObject({ prefix: `${p}X`, padWidth: 6, nextNumber: 100, nextNumberPreview: `${p}X 000100` });
      expect(await auditActions(created.id)).toEqual(['series.created', 'series.updated', 'series.updated']);
    });

    it('PATCH to a prefix another series of the company already owns is 409 and changes nothing', async () => {
      const a = (await api.create(body({ prefix: prefix() }))).json();
      const b = (await api.create(body({ prefix: prefix() }))).json();
      const before = await row(b.id);
      expect((await api.patch(b.id, { prefix: a.prefix })).statusCode).toBe(409);
      expect(await row(b.id)).toEqual(before);
    });

    it('after one committed allocation PATCH of prefix, padWidth or lastIssuedNumber is 409 series_in_use and the row is unchanged', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      const first = await allocate(created.id);
      expect(first).toEqual({ number: 43, formatted: `${created.prefix} 0043`, prefix: created.prefix });
      const before = await row(created.id);
      expect(before).toMatchObject({ initial_next_number: 43, next_number: 44 });
      for (const patch of [{ prefix: 'ZZZ' }, { padWidth: 8 }, { lastIssuedNumber: 0 }, { lastIssuedNumber: 43 }]) {
        const res = await api.patch(created.id, patch);
        expect(res.statusCode, JSON.stringify(patch)).toBe(409);
        expect(res.json().error).toBe('series_in_use');
      }
      expect(await row(created.id)).toEqual(before);
      expect(await auditActions(created.id)).toEqual(['series.created']);
    });

    it('an archived series cannot be edited and archiving is idempotent', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      const archived = await api.archive(created.id);
      expect(archived.statusCode).toBe(200);
      expect(archived.json().archivedAt).not.toBeNull();
      expect((await api.archive(created.id)).statusCode).toBe(200);
      expect((await api.patch(created.id, { padWidth: 5 })).statusCode).toBe(409);
      expect(await auditActions(created.id)).toEqual(['series.created', 'series.archived']);
    });

    it('has no DELETE route and no route that writes the counter', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      const del = await ctx.app.inject({
        method: 'DELETE',
        url: `/v1/series/${created.id}`,
        headers: { authorization: `Bearer ${owner.accessToken}` },
      });
      expect(del.statusCode).toBe(404);
      const routes = ctx.app.registeredRoutes.filter((r) => r.url.includes('/series'));
      expect(routes.length).toBeGreaterThanOrEqual(5);
      expect(routes.map((r) => r.method).filter((m) => m === 'PUT' || m === 'DELETE')).toEqual([]);
    });
  });

  describe('allocateNumber (the caller\'s transaction, no sequence)', () => {
    it('returns number 43 and "ABC 0043" for a series seeded at 42, then 44', async () => {
      const created = (await api.create(body({ prefix: 'ALC' }))).json();
      expect(await allocate(created.id)).toEqual({ number: 43, formatted: 'ALC 0043', prefix: 'ALC' });
      expect(await allocate(created.id)).toEqual({ number: 44, formatted: 'ALC 0044', prefix: 'ALC' });
      expect((await api.next(created.id)).json()).toEqual({ nextNumber: 45, formatted: 'ALC 0045' });
    });

    it('an archived series cannot allocate: 409 with details.reason series_archived, nothing changes', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      await api.archive(created.id);
      const before = await row(created.id);
      await expect(allocate(created.id)).rejects.toMatchObject({
        statusCode: 409,
        code: 'conflict',
        details: { reason: 'series_archived' },
      });
      expect(await row(created.id)).toEqual(before);
    });

    it("another company's series is 404 not_found and nothing changes", async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      const before = await row(created.id);
      await expect(allocate(created.id, otherCtx)).rejects.toMatchObject({ statusCode: 404, code: 'not_found' });
      await expect(allocate('00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({ statusCode: 404 });
      expect(await row(created.id)).toEqual(before);
    });
  });

  describe('another company', () => {
    it('cannot read, edit, preview or archive this series, and does not see it in its list', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      expect((await other.get(created.id)).statusCode).toBe(404);
      expect((await other.patch(created.id, { padWidth: 5 })).statusCode).toBe(404);
      expect((await other.next(created.id)).statusCode).toBe(404);
      expect((await other.archive(created.id)).statusCode).toBe(404);
      const ids = ((await other.list()).json() as Array<{ id: string }>).map((s) => s.id);
      expect(ids).not.toContain(created.id);
      expect(await row(created.id)).toMatchObject({ pad_width: 4, next_number: 43 });
    });
  });

  describe('schema', () => {
    it('the counters have no nextval default, no identity and no generated expression (CLAUDE.md: no DB sequence for fiscal numbers)', async () => {
      const columns = await ctx.db.execute<{
        column_name: string;
        column_default: string | null;
        is_identity: string;
        is_generated: string;
      }>(
        sql`select column_name, column_default, is_identity, is_generated from information_schema.columns
             where table_schema = 'public' and table_name = 'numbering_series'`,
      );
      expect(columns.rows.map((c) => c.column_name)).toEqual(expect.arrayContaining(['next_number', 'initial_next_number']));
      for (const c of columns.rows) {
        expect(c.column_default ?? '', c.column_name).not.toMatch(/nextval/i);
        expect(c.is_identity, c.column_name).toBe('NO');
        expect(c.is_generated, c.column_name).toBe('NEVER');
      }
      const counters = columns.rows.filter((c) => c.column_name === 'next_number' || c.column_name === 'initial_next_number');
      expect(counters.map((c) => c.column_default)).toEqual([null, null]);
      const sequences = await ctx.db.execute<{ n: string }>(
        sql`select count(*)::text as n from pg_class where relkind = 'S' and relname like '%numbering%'`,
      );
      expect(sequences.rows[0]?.n).toBe('0');
    });

    it('the database refuses a counter below the seed and a malformed prefix even if the API is bypassed', async () => {
      const created = (await api.create(body({ prefix: prefix() }))).json();
      await expect(ctx.db.execute(sql`update numbering_series set next_number = 1 where id = ${created.id}`)).rejects.toThrow();
      await expect(ctx.db.execute(sql`update numbering_series set prefix = 'ab-1' where id = ${created.id}`)).rejects.toThrow();
      await expect(ctx.db.execute(sql`update numbering_series set pad_width = 11 where id = ${created.id}`)).rejects.toThrow();
      expect(await row(created.id)).toMatchObject({ next_number: 43 });
    });
  });
});
