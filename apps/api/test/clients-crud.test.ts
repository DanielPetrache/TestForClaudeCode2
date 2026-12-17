import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, testConfig, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';
import { BUCHAREST_ADDRESS, clientsApi, CUI_BACAU, CUI_BUCURESTI, CUI_CLUJ, roCompany } from './helpers/clients';

const CNP = '1850101123456';

describe('clients CRUD: three client types, structured addresses, protected CNP (BASE-03)', () => {
  const logLines: string[] = [];
  let ctx: TestApp;
  let owner: SeededOwner;
  let api: ReturnType<typeof clientsApi>;

  beforeAll(async () => {
    ctx = await buildTestApp({
      config: testConfig({ logLevel: 'info' }),
      logStream: { write: (line: string) => void logLines.push(line) },
    });
    owner = await seedAndLogin(ctx.app, ctx.db);
    api = clientsApi(ctx.app, owner.accessToken);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(async () => {
    await ctx.db.execute(sql`delete from clients`);
  });

  const auditActions = async (entityId: string): Promise<string[]> => {
    const result = await ctx.db.execute<{ action: string }>(
      sql`select action from audit_events where entity_id = ${entityId} order by occurred_at, id`,
    );
    return result.rows.map((r) => r.action);
  };

  describe('creating the three types', () => {
    it('creates a Romanian company: normalised CUI, comma-below name, not-verified warning', async () => {
      const res = await api.create(
        roCompany({ cui: 'RO 14399840', name: 'Client Bucureşti SRL', registrationNumber: 'J40/1/2000' }),
      );
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body).toMatchObject({
        clientType: 'ro_company',
        cui: '14399840',
        name: 'Client București SRL',
        registrationNumber: 'J40/1/2000',
        warnings: ['not_verified_at_anaf'],
        anafVerifiedAt: null,
        archivedAt: null,
        hasCnp: false,
        cnpMasked: null,
        address: { country: 'RO', countyCode: 'B', sector: 2, city: 'București' },
      });
      expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('creates an individual with a CNP: only hasCnp and a last-four mask come back', async () => {
      const res = await api.create({
        clientType: 'individual',
        name: 'Ion Popescu',
        cnp: CNP,
        address: { country: 'RO', countyCode: 'CJ', city: 'Cluj-Napoca', street: 'Strada Memorandumului' },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body).toMatchObject({ clientType: 'individual', hasCnp: true, cnpMasked: '*********3456', cui: null, warnings: [] });
      expect(res.body).not.toContain(CNP);
      expect(body).not.toHaveProperty('cnp');

      const row = await ctx.db.execute<{ cnp_encrypted: string }>(
        sql`select cnp_encrypted from clients where id = ${body.id}`,
      );
      const stored = row.rows[0]?.cnp_encrypted ?? '';
      expect(stored.startsWith('v1:')).toBe(true);
      expect(stored).not.toContain(CNP);

      const get = await api.get(body.id);
      expect(get.statusCode).toBe(200);
      expect(get.body).not.toContain(CNP);
      expect(get.json()).not.toHaveProperty('cnp');
      expect(get.json()).toMatchObject({ hasCnp: true, cnpMasked: '*********3456' });
    });

    it('never writes the CNP to the audit payload or the log output', async () => {
      const res = await api.create({
        clientType: 'individual',
        name: 'Maria Ionescu',
        cnp: CNP,
        address: { country: 'RO', countyCode: 'B', sector: 1, city: 'București' },
      });
      expect(res.statusCode).toBe(201);
      const id = res.json().id as string;
      await api.patch(id, { phone: '0722000000' });

      const audit = await ctx.db.execute<{ payload: string }>(
        sql`select payload::text as payload from audit_events where entity_id = ${id}`,
      );
      expect(audit.rows.length).toBe(2);
      for (const row of audit.rows) expect(row.payload).not.toContain(CNP);
      expect(audit.rows[0]?.payload).toContain('"hasCnp":true');

      expect(logLines.length).toBeGreaterThan(0);
      expect(logLines.join('\n')).not.toContain(CNP);
    });

    it('creates an individual without a CNP and with a foreign address', async () => {
      const res = await api.create({ clientType: 'individual', name: 'Hans Mueller', address: { country: 'DE', city: 'Berlin' } });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ hasCnp: false, cnpMasked: null, address: { country: 'DE', countyCode: null, sector: null } });
    });

    it('creates a foreign client with a foreign tax id', async () => {
      const res = await api.create({
        clientType: 'foreign',
        name: 'Acme GmbH',
        foreignTaxId: 'DE123456789',
        email: 'billing@acme.example',
        address: { country: 'DE', city: 'Berlin', street: 'Unter den Linden', streetNumber: '1', postalCode: '10117' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({
        clientType: 'foreign',
        foreignTaxId: 'DE123456789',
        cui: null,
        warnings: [],
        address: { country: 'DE', city: 'Berlin', postalCode: '10117' },
      });
    });
  });

  describe('rejections', () => {
    const foreignBody = (address: Record<string, unknown>) => ({ clientType: 'foreign', name: 'Acme GmbH', address });

    it.each([
      ['foreign with a county code', foreignBody({ country: 'DE', countyCode: 'B', city: 'Berlin' })],
      ['foreign with a sector', foreignBody({ country: 'DE', sector: 1, city: 'Berlin' })],
      ['foreign with country RO', foreignBody({ country: 'RO', countyCode: 'B', sector: 1, city: 'București' })],
      ['ro_company with a bad check digit', roCompany({ cui: '14399841' })],
      ['ro_company with a non-numeric cui', roCompany({ cui: 'abc' })],
      ['ro_company without cui', { clientType: 'ro_company', name: 'X SRL', address: BUCHAREST_ADDRESS }],
      ['individual with a cui', { clientType: 'individual', name: 'Ion', cui: CUI_BUCURESTI, address: BUCHAREST_ADDRESS }],
      ['ro_company with a CNP', roCompany({ cnp: CNP })],
      ['ro_company in county CJ with a sector', roCompany({ address: { country: 'RO', countyCode: 'CJ', sector: 1, city: 'Cluj-Napoca' } })],
      ['ro_company in Bucharest without a sector', roCompany({ address: { country: 'RO', countyCode: 'B', city: 'București' } })],
      ['ro_company with a foreign address', roCompany({ address: { country: 'DE', city: 'Berlin' } })],
      ['an individual RO address without a county', { clientType: 'individual', name: 'Ion', address: { country: 'RO', city: 'Cluj-Napoca' } }],
      ['an individual with a CNP of an impossible month', { clientType: 'individual', name: 'Ion', cnp: '0850101123456', address: BUCHAREST_ADDRESS }],
      ['an individual with a CNP of an impossible month (13)', { clientType: 'individual', name: 'Ion', cnp: '1851301123456', address: BUCHAREST_ADDRESS }],
      ['an individual with a short CNP', { clientType: 'individual', name: 'Ion', cnp: '12345', address: BUCHAREST_ADDRESS }],
      ['an unknown client type', { clientType: 'company', name: 'X', address: BUCHAREST_ADDRESS }],
      ['an unknown key', roCompany({ isAdmin: true })],
      ['an empty name', roCompany({ name: '   ' })],
    ])('400 for %s', async (_label, payload) => {
      const res = await api.create(payload);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('validation_error');
      const count = await ctx.db.execute<{ n: string }>(sql`select count(*)::text as n from clients`);
      expect(count.rows[0]?.n).toBe('0');
    });

    it('does not echo a rejected CNP in the error body', async () => {
      const res = await api.create({ clientType: 'individual', name: 'Ion', cnp: '0850101123456', address: BUCHAREST_ADDRESS });
      expect(res.statusCode).toBe(400);
      expect(res.body).not.toContain('0850101123456');
    });
  });

  describe('database CHECK backstop (T-1-36)', () => {
    const insert = (cols: string, values: unknown[]) =>
      ctx.pool.query(
        `insert into clients (company_id, ${cols}) values ($1, ${values.map((_v, i) => `$${i + 2}`).join(', ')})`,
        [owner.companyId, ...values],
      );

    it('refuses a ro_company row without a cui', async () => {
      await expect(insert('client_type, name, country, county_code, sector, city', ['ro_company', 'X', 'RO', 'B', 2, 'București'])).rejects.toMatchObject({ code: '23514' });
    });

    it('refuses a foreign row with country RO', async () => {
      await expect(insert('client_type, name, country, county_code, sector, city', ['foreign', 'X', 'RO', 'B', 2, 'București'])).rejects.toMatchObject({ code: '23514' });
    });

    it('refuses a Bucharest row without a sector, a sector outside Bucharest and a county on a foreign address', async () => {
      await expect(insert('client_type, name, country, county_code, city', ['individual', 'X', 'RO', 'B', 'București'])).rejects.toMatchObject({ code: '23514' });
      await expect(insert('client_type, name, country, county_code, sector, city', ['individual', 'X', 'RO', 'CJ', 1, 'Cluj'])).rejects.toMatchObject({ code: '23514' });
      await expect(insert('client_type, name, country, county_code, city', ['individual', 'X', 'DE', 'B', 'Berlin'])).rejects.toMatchObject({ code: '23514' });
      await expect(insert('client_type, name, country, sector, city', ['foreign', 'X', 'DE', 3, 'Berlin'])).rejects.toMatchObject({ code: '23514' });
    });

    it('refuses a cnp on a non-individual, a cui on an individual and a foreign tax id on a company', async () => {
      await expect(insert('client_type, name, cui, cnp_encrypted, country, county_code, sector, city', ['ro_company', 'X', '14399840', 'v1:x', 'RO', 'B', 2, 'București'])).rejects.toMatchObject({ code: '23514' });
      await expect(insert('client_type, name, cui, country, county_code, sector, city', ['individual', 'X', '14399840', 'RO', 'B', 2, 'București'])).rejects.toMatchObject({ code: '23514' });
      await expect(insert('client_type, name, cui, foreign_tax_id, country, county_code, sector, city', ['ro_company', 'X', '14399840', 'DE1', 'RO', 'B', 2, 'București'])).rejects.toMatchObject({ code: '23514' });
    });

    it('refuses an unknown client type', async () => {
      await expect(insert('client_type, name, country, city', ['partner', 'X', 'DE', 'Berlin'])).rejects.toMatchObject({ code: '23514' });
    });
  });

  describe('listing and search', () => {
    beforeEach(async () => {
      await api.create(roCompany({ cui: CUI_BUCURESTI, name: 'Alfa București SRL' }));
      await api.create(roCompany({ cui: CUI_CLUJ, name: 'Beta Cluj SRL', address: { country: 'RO', countyCode: 'CJ', city: 'Cluj-Napoca' } }));
      await api.create({ clientType: 'individual', name: 'Reducere 100% Ion', address: BUCHAREST_ADDRESS });
      await api.create({ clientType: 'individual', name: 'Under_score Maria', address: BUCHAREST_ADDRESS });
      await api.create({ clientType: 'foreign', name: 'Acme GmbH', address: { country: 'DE', city: 'Berlin' } });
    });

    const names = async (query: string): Promise<string[]> => {
      const res = await api.list(query);
      expect(res.statusCode).toBe(200);
      return (res.json().items as Array<{ name: string }>).map((c) => c.name);
    };

    it('lists active clients ordered by name', async () => {
      expect(await names('')).toEqual(['Acme GmbH', 'Alfa București SRL', 'Beta Cluj SRL', 'Reducere 100% Ion', 'Under_score Maria']);
    });

    it('finds by a name fragment, case-insensitively', async () => {
      expect(await names('?q=bucure')).toEqual(['Alfa București SRL']);
      expect(await names('?q=CLUJ')).toEqual(['Beta Cluj SRL']);
    });

    it('treats a percent sign, an underscore and a backslash as literal characters', async () => {
      expect(await names('?q=%25')).toEqual(['Reducere 100% Ion']);
      expect(await names('?q=_')).toEqual(['Under_score Maria']);
      expect(await names('?q=%5C')).toEqual([]);
      expect(await names('?q=%25ion')).toEqual([]);
    });

    it('finds by a CUI prefix', async () => {
      expect(await names('?q=1439')).toEqual(['Alfa București SRL']);
      expect(await names('?q=RO%205022')).toEqual(['Beta Cluj SRL']);
    });

    it('filters by client type', async () => {
      expect(await names('?type=individual')).toEqual(['Reducere 100% Ion', 'Under_score Maria']);
      expect(await names('?type=foreign')).toEqual(['Acme GmbH']);
      expect((await api.list('?type=bogus')).statusCode).toBe(400);
    });

    it('shows archived clients only with includeArchived=true', async () => {
      const all = (await api.list()).json().items as Array<{ id: string; name: string }>;
      const acme = all.find((c) => c.name === 'Acme GmbH');
      expect((await api.archive(acme?.id ?? '')).statusCode).toBe(200);
      expect(await names('')).not.toContain('Acme GmbH');
      expect(await names('?includeArchived=true')).toContain('Acme GmbH');
    });
  });

  describe('PATCH, archive and restore', () => {
    it('changes only the fields present and writes one audit row per mutation', async () => {
      const created = (await api.create(roCompany({ name: 'Original SRL', email: 'a@b.example', phone: '0711111111' }))).json();
      const patched = await api.patch(created.id, { street: 'Strada Noua', phone: null });
      expect(patched.statusCode).toBe(200);
      const body = patched.json();
      expect(body.address.street).toBe('Strada Noua');
      expect(body.phone).toBeNull();
      expect(body).toMatchObject({ name: 'Original SRL', email: 'a@b.example', cui: CUI_BUCURESTI, address: { city: 'București', sector: 2 } });
      expect(await auditActions(created.id)).toEqual(['client.created', 'client.updated']);
    });

    it('rejects clientType, an empty body and a field that does not belong to the type', async () => {
      const company = (await api.create(roCompany())).json();
      expect((await api.patch(company.id, { clientType: 'foreign' })).statusCode).toBe(400);
      expect((await api.patch(company.id, {})).statusCode).toBe(400);
      expect((await api.patch(company.id, { cnp: CNP })).statusCode).toBe(400);
      expect((await api.patch(company.id, { foreignTaxId: 'X1' })).statusCode).toBe(400);
      expect((await api.patch(company.id, { cui: '14399841' })).statusCode).toBe(400);
      const individual = (await api.create({ clientType: 'individual', name: 'Ion', address: BUCHAREST_ADDRESS })).json();
      expect((await api.patch(individual.id, { cui: CUI_CLUJ })).statusCode).toBe(400);
      expect((await api.patch(individual.id, { anafVerified: true })).statusCode).toBe(400);
    });

    it('validates the merged address: a county change needs its sector rule', async () => {
      const company = (await api.create(roCompany())).json();
      expect((await api.patch(company.id, { countyCode: 'CJ' })).statusCode).toBe(400);
      const ok = await api.patch(company.id, { countyCode: 'CJ', sector: null, city: 'Cluj-Napoca' });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().address).toMatchObject({ countyCode: 'CJ', sector: null, city: 'Cluj-Napoca' });
      const foreign = (await api.create({ clientType: 'foreign', name: 'Acme', address: { country: 'DE', city: 'Berlin' } })).json();
      expect((await api.patch(foreign.id, { country: 'RO' })).statusCode).toBe(400);
      expect((await api.patch(foreign.id, { countyCode: 'B' })).statusCode).toBe(400);
    });

    it('sets, replaces and clears a CNP on an individual without ever returning it', async () => {
      const created = (await api.create({ clientType: 'individual', name: 'Ion', address: BUCHAREST_ADDRESS })).json();
      const set = await api.patch(created.id, { cnp: CNP });
      expect(set.json()).toMatchObject({ hasCnp: true, cnpMasked: '*********3456' });
      const replaced = await api.patch(created.id, { cnp: '2900101123457' });
      expect(replaced.json()).toMatchObject({ hasCnp: true, cnpMasked: '*********3457' });
      expect((await api.patch(created.id, { cnp: '0850101123456' })).statusCode).toBe(400);
      const cleared = await api.patch(created.id, { cnp: null });
      expect(cleared.json()).toMatchObject({ hasCnp: false, cnpMasked: null });
    });

    it('archive then restore round-trips and audits each step; both are idempotent', async () => {
      const created = (await api.create(roCompany())).json();
      const archived = await api.archive(created.id);
      expect(archived.statusCode).toBe(200);
      expect(archived.json().archivedAt).not.toBeNull();
      expect((await api.archive(created.id)).statusCode).toBe(200);
      const restored = await api.restore(created.id);
      expect(restored.statusCode).toBe(200);
      expect(restored.json().archivedAt).toBeNull();
      expect((await api.restore(created.id)).statusCode).toBe(200);
      expect(await auditActions(created.id)).toEqual(['client.created', 'client.archived', 'client.restored']);
    });

    it('exposes no DELETE route', async () => {
      const created = (await api.create(roCompany())).json();
      const res = await ctx.app.inject({ method: 'DELETE', url: `/v1/clients/${created.id}`, headers: { authorization: `Bearer ${owner.accessToken}` } });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('another company', () => {
    it('cannot read, edit, archive, restore or list this client', async () => {
      const created = (await api.create(roCompany({ cui: CUI_BACAU }))).json();
      const second = await createSecondTenant(ctx.db, ctx.app.deps.config);
      const other = clientsApi(ctx.app, second.accessToken);
      expect((await other.get(created.id)).statusCode).toBe(404);
      expect((await other.patch(created.id, { name: 'Hijacked' })).statusCode).toBe(404);
      expect((await other.archive(created.id)).statusCode).toBe(404);
      expect((await other.restore(created.id)).statusCode).toBe(404);
      expect((await other.diff(created.id)).statusCode).toBe(404);
      expect((await other.list('?includeArchived=true')).json().items).toEqual([]);
      const row = await ctx.db.execute<{ name: string; archived_at: string | null }>(
        sql`select name, archived_at from clients where id = ${created.id}`,
      );
      expect(row.rows[0]).toMatchObject({ name: 'Client Test SRL', archived_at: null });
    });

    it('an id that is not a uuid is a 400', async () => {
      expect((await api.get('not-a-uuid')).statusCode).toBe(400);
    });
  });
});
