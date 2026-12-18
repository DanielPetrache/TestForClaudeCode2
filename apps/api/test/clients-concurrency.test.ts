import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';
import { clientsApi, CUI_BACAU, CUI_BUCURESTI, CUI_CLUJ, roCompany } from './helpers/clients';

describe('clients: duplicate-CUI idempotency and concurrent-create safety', () => {
  let ctx: TestApp;
  let owner: SeededOwner;
  let api: ReturnType<typeof clientsApi>;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
    api = clientsApi(ctx.app, owner.accessToken);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`delete from clients`);
  });

  const rowCount = async (cui: string): Promise<number> => {
    const res = await ctx.db.execute<{ n: string }>(sql`select count(*)::text as n from clients where cui = ${cui}`);
    return Number(res.rows[0]?.n);
  };
  const createdTotal = async (): Promise<number> => {
    const res = await ctx.db.execute<{ n: string }>(sql`select count(*)::text as n from audit_events where action = 'client.created'`);
    return Number(res.rows[0]?.n);
  };
  const createdAuditRows = async (entityId: string): Promise<number> => {
    const res = await ctx.db.execute<{ n: string }>(
      sql`select count(*)::text as n from audit_events where entity_id = ${entityId} and action = 'client.created'`,
    );
    return Number(res.rows[0]?.n);
  };

  it('the same CUI twice in a row is 201 then 409 naming the first client, and one row', async () => {
    const first = await api.create(roCompany({ cui: CUI_BUCURESTI, name: 'Prima SRL' }));
    expect(first.statusCode).toBe(201);
    const second = await api.create(roCompany({ cui: `RO${CUI_BUCURESTI}`, name: 'A doua SRL' }));
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({
      error: 'conflict',
      details: { existingClientId: first.json().id, existingArchived: false },
    });
    expect(await rowCount(CUI_BUCURESTI)).toBe(1);
    const stored = await ctx.db.execute<{ name: string }>(sql`select name from clients where cui = ${CUI_BUCURESTI}`);
    expect(stored.rows[0]?.name).toBe('Prima SRL');
  });

  it('an archived client still owns its CUI: 409 with existingArchived, then restore brings it back', async () => {
    const first = (await api.create(roCompany({ cui: CUI_CLUJ }))).json();
    expect((await api.archive(first.id)).statusCode).toBe(200);
    const again = await api.create(roCompany({ cui: CUI_CLUJ }));
    expect(again.statusCode).toBe(409);
    expect(again.json().details).toEqual({ existingClientId: first.id, existingArchived: true });
    const restored = await api.restore(first.id);
    expect(restored.statusCode).toBe(200);
    expect(restored.json().archivedAt).toBeNull();
    expect(await rowCount(CUI_CLUJ)).toBe(1);
  });

  it('changing a cui to one that is taken is a 409 naming the other client and changes nothing', async () => {
    const a = (await api.create(roCompany({ cui: CUI_BUCURESTI }))).json();
    const b = (await api.create(roCompany({ cui: CUI_CLUJ }))).json();
    const res = await api.patch(b.id, { cui: CUI_BUCURESTI });
    expect(res.statusCode).toBe(409);
    expect(res.json().details).toEqual({ existingClientId: a.id, existingArchived: false });
    expect((await api.get(b.id)).json().cui).toBe(CUI_CLUJ);
  });

  it.each([CUI_BUCURESTI, CUI_CLUJ, CUI_BACAU])(
    'two simultaneous POSTs of CUI %s give one 201 and one 409, one row and one created audit row',
    async (cui) => {
      const auditBefore = await createdTotal();
      const [x, y] = await Promise.all([
        api.create(roCompany({ cui, name: 'Cursa X SRL' })),
        api.create(roCompany({ cui, name: 'Cursa Y SRL' })),
      ]);
      expect([x.statusCode, y.statusCode].sort()).toEqual([201, 409]);
      const winner = x.statusCode === 201 ? x : y;
      const loser = x.statusCode === 201 ? y : x;
      expect(loser.json().details).toEqual({ existingClientId: winner.json().id, existingArchived: false });
      expect(await rowCount(cui)).toBe(1);
      expect(await createdAuditRows(winner.json().id)).toBe(1);
      // the losing request left no audit row: exactly one more created row than before the race
      expect(await createdTotal()).toBe(auditBefore + 1);
    },
  );

  it('uniqueness is per company: the same CUI in a second tenant is a 201', async () => {
    expect((await api.create(roCompany({ cui: CUI_BACAU }))).statusCode).toBe(201);
    const second = await createSecondTenant(ctx.db, ctx.app.deps.config);
    const other = clientsApi(ctx.app, second.accessToken);
    const res = await other.create(roCompany({ cui: CUI_BACAU }));
    expect(res.statusCode).toBe(201);
    const count = await ctx.db.execute<{ n: string }>(sql`select count(*)::text as n from clients where cui = ${CUI_BACAU}`);
    expect(Number(count.rows[0]?.n)).toBe(2);
  });

  it('two concurrent PATCHes of different fields are both applied (no lost update)', async () => {
    const created = (await api.create(roCompany({ phone: '0711111111' }))).json();
    for (let round = 0; round < 3; round++) {
      const [a, b] = await Promise.all([
        api.patch(created.id, { street: `Strada ${round}` }),
        api.patch(created.id, { email: `round${round}@example.test` }),
      ]);
      expect(a.statusCode).toBe(200);
      expect(b.statusCode).toBe(200);
      const body = (await api.get(created.id)).json();
      expect(body.address.street).toBe(`Strada ${round}`);
      expect(body.email).toBe(`round${round}@example.test`);
      expect(body.phone).toBe('0711111111');
    }
  });
});
