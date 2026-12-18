import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';

/** Thin wrappers over app.inject for the services routes. */
function servicesApi(app: FastifyInstance, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  return {
    create: (payload: unknown) => app.inject({ method: 'POST', url: '/v1/services', headers, payload: payload as object }),
    get: (id: string) => app.inject({ method: 'GET', url: `/v1/services/${id}`, headers }),
    list: (query = '') => app.inject({ method: 'GET', url: `/v1/services${query}`, headers }),
    patch: (id: string, payload: unknown) =>
      app.inject({ method: 'PATCH', url: `/v1/services/${id}`, headers, payload: payload as object }),
    archive: (id: string) => app.inject({ method: 'POST', url: `/v1/services/${id}/archive`, headers }),
    restore: (id: string) => app.inject({ method: 'POST', url: `/v1/services/${id}/restore`, headers }),
  };
}

const svc = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  name: 'Consultanță IT',
  unitPrice: '10.5',
  unitCode: 'HUR',
  vatCategory: 'standard',
  ...overrides,
});

describe('services catalog: net price, unit code and dated VAT category (BASE-04)', () => {
  const clock = { now: new Date('2026-12-17T10:00:00.000Z') };
  let ctx: TestApp;
  let owner: SeededOwner;
  let api: ReturnType<typeof servicesApi>;
  let secondApi: ReturnType<typeof servicesApi>;

  beforeAll(async () => {
    ctx = await buildTestApp({ now: () => clock.now });
    owner = await seedAndLogin(ctx.app, ctx.db);
    api = servicesApi(ctx.app, owner.accessToken);
    const second = await createSecondTenant(ctx.db, ctx.app.deps.config);
    secondApi = servicesApi(ctx.app, second.accessToken);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    clock.now = new Date('2026-12-17T10:00:00.000Z');
    await ctx.db.execute(sql`delete from services`);
  });

  const storedPrice = async (id: string): Promise<string> => {
    const res = await ctx.db.execute<{ unit_price: string }>(sql`select unit_price::text as unit_price from services where id = ${id}`);
    return res.rows[0]?.unit_price ?? '';
  };
  const auditActions = async (entityId: string): Promise<string[]> => {
    const res = await ctx.db.execute<{ action: string }>(
      sql`select action from audit_events where entity_id = ${entityId} order by occurred_at, id`,
    );
    return res.rows.map((r) => r.action);
  };

  describe('empty and create', () => {
    it('lists [] for a company with no services', async () => {
      const res = await api.list();
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([]);
    });

    it('creates a service: cedilla stored as comma-below, price padded to 4 decimals, rate resolved for today, read back unchanged', async () => {
      const res = await api.create(svc({ name: 'Consultan\u0163\u0103 IT' }));
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body).toMatchObject({
        name: 'Consultan\u021B\u0103 IT',
        unitPrice: '10.5000',
        unitCode: 'HUR',
        currency: 'RON',
        vatCategory: 'standard',
        vatRateEffective: '21.00',
        archivedAt: null,
      });
      const read = await api.get(body.id);
      expect(read.statusCode).toBe(200);
      expect(read.json()).toEqual(body);
      expect(await auditActions(body.id)).toEqual(['service.created']);
    });

    it('defaults the unit code to C62 and accepts the four unit codes', async () => {
      const first = await api.create({ name: 'Fara unitate', unitPrice: '1', vatCategory: 'exempt' });
      expect(first.statusCode).toBe(201);
      expect(first.json().unitCode).toBe('C62');
      for (const [i, unitCode] of ['C62', 'HUR', 'DAY', 'MON'].entries()) {
        expect((await api.create(svc({ name: `Unit ${i}`, unitCode }))).statusCode).toBe(201);
      }
    });
  });

  describe('boundary, precision and rejections', () => {
    it('accepts 0 and 9999999999.9999 and stores them exactly (padded, never rounded)', async () => {
      const zero = await api.create(svc({ name: 'Zero', unitPrice: '0' }));
      expect(zero.statusCode).toBe(201);
      expect(zero.json().unitPrice).toBe('0.0000');
      expect(await storedPrice(zero.json().id)).toBe('0.0000');
      const max = await api.create(svc({ name: 'Max', unitPrice: '9999999999.9999' }));
      expect(max.statusCode).toBe(201);
      expect(max.json().unitPrice).toBe('9999999999.9999');
      expect(await storedPrice(max.json().id)).toBe('9999999999.9999');
    });

    it.each(['-0.01', '10000000000', '10.12345', '1e3', '', ' 10', '10,5', '01.5', '.5'])('rejects the price %j with 400', async (unitPrice) => {
      const res = await api.create(svc({ name: `Pret ${unitPrice}`, unitPrice }));
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('validation_error');
      expect((await api.list()).json()).toEqual([]);
    });

    it('rejects a JSON number as the price and never coerces it', async () => {
      const res = await api.create(svc({ unitPrice: 10.5 }));
      expect(res.statusCode).toBe(400);
      expect((await api.list()).json()).toEqual([]);
    });

    it('pads 10.5 to 10.5000 and keeps 10.1234 exactly', async () => {
      const a = (await api.create(svc({ name: 'A', unitPrice: '10.5' }))).json();
      expect(a.unitPrice).toBe('10.5000');
      const b = (await api.create(svc({ name: 'B', unitPrice: '10.1234' }))).json();
      expect(b.unitPrice).toBe('10.1234');
      expect(await storedPrice(b.id)).toBe('10.1234');
    });

    it('rejects an empty or whitespace-only name, accepts 1 and 200 code points, rejects 201', async () => {
      expect((await api.create(svc({ name: '' }))).statusCode).toBe(400);
      expect((await api.create(svc({ name: '   ' }))).statusCode).toBe(400);
      expect((await api.create(svc({ name: 'A' }))).statusCode).toBe(201);
      const diacritics = '\u0103\u00E2\u00EE\u0219\u021B';
      const name200 = diacritics.repeat(40);
      expect(Array.from(name200)).toHaveLength(200);
      expect((await api.create(svc({ name: name200 }))).statusCode).toBe(201);
      expect((await api.create(svc({ name: `${name200}x` }))).statusCode).toBe(400);
    });

    it('rejects an unknown unit code, an unknown VAT category and a body carrying a literal rate', async () => {
      expect((await api.create(svc({ unitCode: 'XYZ' }))).statusCode).toBe(400);
      expect((await api.create(svc({ vatCategory: 'super' }))).statusCode).toBe(400);
      expect((await api.create(svc({ vatRate: '21.00' }))).statusCode).toBe(400);
      expect((await api.create(svc({ vatRateEffective: '21.00' }))).statusCode).toBe(400);
      expect((await api.create(svc({ currency: 'EUR' }))).statusCode).toBe(400);
      expect((await api.list()).json()).toEqual([]);
    });
  });

  describe('name uniqueness (encoding)', () => {
    it('refuses the same name in another case or with cedilla while active, allows it after archiving, refuses restore of the duplicate', async () => {
      const first = await api.create(svc({ name: 'Consultan\u021B\u0103 IT' }));
      expect(first.statusCode).toBe(201);
      const dup = await api.create(svc({ name: 'consultan\u0163\u0103 it' }));
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error).toBe('conflict');
      expect((await api.list()).json()).toHaveLength(1);

      expect((await api.archive(first.json().id)).statusCode).toBe(200);
      const again = await api.create(svc({ name: 'consultan\u0163\u0103 it' }));
      expect(again.statusCode).toBe(201);

      const restore = await api.restore(first.json().id);
      expect(restore.statusCode).toBe(409);
      expect(restore.json().error).toBe('conflict');
    });

    it('lets the second company use the same name', async () => {
      await api.create(svc());
      expect((await secondApi.create(svc())).statusCode).toBe(201);
    });
  });

  describe('dated VAT rate (the service stores only the category)', () => {
    it('resolves the reduced rate by date: 9.00 on 2025-07-31, 11.00 on 2025-08-01; exempt and zero are 0.00', async () => {
      const reduced = (await api.create(svc({ name: 'Redus', vatCategory: 'reduced' }))).json();
      const exempt = (await api.create(svc({ name: 'Scutit', vatCategory: 'exempt' }))).json();
      const zero = (await api.create(svc({ name: 'Zero', vatCategory: 'zero' }))).json();
      clock.now = new Date('2025-07-31T10:00:00.000Z');
      expect((await api.get(reduced.id)).json().vatRateEffective).toBe('9.00');
      expect((await api.get(exempt.id)).json().vatRateEffective).toBe('0.00');
      expect((await api.get(zero.id)).json().vatRateEffective).toBe('0.00');
      clock.now = new Date('2025-08-01T10:00:00.000Z');
      expect((await api.get(reduced.id)).json().vatRateEffective).toBe('11.00');
      const listed = (await api.list()).json() as Array<{ id: string; vatRateEffective: string | null }>;
      expect(listed.find((s) => s.id === reduced.id)?.vatRateEffective).toBe('11.00');
    });

    it('uses the Bucharest calendar day: 22:30 UTC on 2025-07-31 is already 2025-08-01 in Romania', async () => {
      const standard = (await api.create(svc({ name: 'Standard' }))).json();
      clock.now = new Date('2025-07-31T20:59:59.000Z');
      expect((await api.get(standard.id)).json().vatRateEffective).toBe('19.00');
      clock.now = new Date('2025-07-31T21:00:00.000Z');
      expect((await api.get(standard.id)).json().vatRateEffective).toBe('21.00');
    });

    it('the services table has no column whose name contains "rate" and no stored rate', async () => {
      const res = await ctx.db.execute<{ column_name: string }>(
        sql`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'services'`,
      );
      expect(res.rows.length).toBeGreaterThan(5);
      expect(res.rows.map((r) => r.column_name).filter((c) => c.toLowerCase().includes('rate'))).toEqual([]);
    });
  });

  describe('PATCH, archive and restore', () => {
    it('PATCH changes only the fields present and audits the change', async () => {
      const created = (await api.create(svc({ description: 'Initial' }))).json();
      const res = await api.patch(created.id, { unitPrice: '99.99' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        id: created.id,
        name: created.name,
        description: 'Initial',
        unitPrice: '99.9900',
        unitCode: 'HUR',
        vatCategory: 'standard',
      });
      const renamed = await api.patch(created.id, { name: 'Alt nume', vatCategory: 'reduced', unitCode: 'DAY', description: null });
      expect(renamed.json()).toMatchObject({
        name: 'Alt nume',
        description: null,
        unitPrice: '99.9900',
        unitCode: 'DAY',
        vatCategory: 'reduced',
        vatRateEffective: '11.00',
      });
      expect(await auditActions(created.id)).toEqual(['service.created', 'service.updated', 'service.updated']);
    });

    it('PATCH rejects a rename to another active service name with 409 and bad values with 400', async () => {
      await api.create(svc({ name: 'Unu' }));
      const two = (await api.create(svc({ name: 'Doi' }))).json();
      expect((await api.patch(two.id, { name: 'UNU' })).statusCode).toBe(409);
      expect((await api.patch(two.id, { unitPrice: '1.23456' })).statusCode).toBe(400);
      expect((await api.patch(two.id, { unitPrice: 5 })).statusCode).toBe(400);
      expect((await api.patch(two.id, { vatRate: '21.00' })).statusCode).toBe(400);
      expect((await api.patch(two.id, { name: '  ' })).statusCode).toBe(400);
      expect((await api.get(two.id)).json().name).toBe('Doi');
    });

    it('archive hides the service from the default list; includeArchived=true shows it; restore brings it back; both are audited and idempotent', async () => {
      const created = (await api.create(svc())).json();
      const archived = await api.archive(created.id);
      expect(archived.statusCode).toBe(200);
      expect(archived.json().archivedAt).not.toBeNull();
      expect((await api.list()).json()).toEqual([]);
      expect(((await api.list('?includeArchived=true')).json() as unknown[]).length).toBe(1);
      expect((await api.archive(created.id)).statusCode).toBe(200);
      const restored = await api.restore(created.id);
      expect(restored.statusCode).toBe(200);
      expect(restored.json().archivedAt).toBeNull();
      expect(((await api.list()).json() as unknown[]).length).toBe(1);
      expect(await auditActions(created.id)).toEqual(['service.created', 'service.archived', 'service.restored']);
    });

    it('has no DELETE route', async () => {
      const created = (await api.create(svc())).json();
      const res = await ctx.app.inject({
        method: 'DELETE',
        url: `/v1/services/${created.id}`,
        headers: { authorization: `Bearer ${owner.accessToken}` },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('another company', () => {
    it('cannot read, edit, archive or restore this service, and does not see it in its list', async () => {
      const created = (await api.create(svc())).json();
      const other = secondApi;
      expect((await other.get(created.id)).statusCode).toBe(404);
      expect((await other.patch(created.id, { name: 'Hijacked' })).statusCode).toBe(404);
      expect((await other.archive(created.id)).statusCode).toBe(404);
      expect((await other.restore(created.id)).statusCode).toBe(404);
      expect((await other.list()).json()).toEqual([]);
      expect((await api.get(created.id)).json().name).toBe(created.name);
    });
  });
});
