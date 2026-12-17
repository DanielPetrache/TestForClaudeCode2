import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';

const VALID_BODY = {
  legalName: 'Popescu Ion PFA',
  fiscalCode: '14399840',
  registrationNumber: 'F40/1234/2020',
  caenCode: '6201',
  address: {
    country: 'RO',
    countyCode: 'B',
    sector: 6,
    city: 'București',
    street: 'Calea Victoriei',
    streetNumber: '10',
    addressDetails: 'bl. A1, sc. 2, ap. 14',
    postalCode: '010061',
  },
  email: 'owner@example.test',
  phone: '+40 721 000 000',
};

type CompanyRow = Record<string, unknown>;

describe('company profile: GET/PUT /v1/company', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const auth = () => ({ authorization: `Bearer ${owner.accessToken}` });
  const get = () => ctx.app.inject({ method: 'GET', url: '/v1/company', headers: auth() });
  const put = (payload: unknown) => ctx.app.inject({ method: 'PUT', url: '/v1/company', headers: auth(), payload: payload as object });
  const withAddress = (patch: Record<string, unknown>) => ({ ...VALID_BODY, address: { ...VALID_BODY.address, ...patch } });
  const companyRow = async (): Promise<CompanyRow> => {
    const result = await ctx.db.execute<CompanyRow>(sql`select * from companies where id = ${owner.companyId}`);
    return result.rows[0] as CompanyRow;
  };
  const auditRows = async () => {
    const result = await ctx.db.execute<{ payload: { before: Record<string, unknown>; after: Record<string, unknown> } }>(
      sql`select payload from audit_events where action = 'company.updated' and company_id = ${owner.companyId} order by occurred_at`,
    );
    return result.rows;
  };

  it('GET without a token is 401', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/company' });
    expect(res.statusCode).toBe(401);
  });

  it('after seeding, GET returns the seed name, entity type pfa, no fiscal code and no lock date', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.id).toBe(owner.companyId);
    expect(body.legalName).toBe('Test PFA');
    expect(body.entityType).toBe('pfa');
    expect(body.fiscalCode).toBeNull();
    expect(body.fiscalLockDate).toBeNull();
  });

  it('PUT with a full valid body is read back unchanged and writes one company.updated audit row with before and after', async () => {
    const res = await put(VALID_BODY);
    expect(res.statusCode).toBe(200);
    const read = (await get()).json();
    expect(read.legalName).toBe('Popescu Ion PFA');
    expect(read.fiscalCode).toBe('14399840');
    expect(read.registrationNumber).toBe('F40/1234/2020');
    expect(read.caenCode).toBe('6201');
    expect(read.address).toEqual(VALID_BODY.address);
    expect(read.email).toBe('owner@example.test');
    expect(read.phone).toBe('+40 721 000 000');
    expect(read.entityType).toBe('pfa');
    expect(read.fiscalLockDate).toBeNull();

    const rows = await auditRows();
    expect(rows).toHaveLength(1);
    const payload = rows[0]!.payload;
    expect(payload.before.legalName).toBe('Test PFA');
    expect(payload.after.legalName).toBe('Popescu Ion PFA');
    expect(payload.after.fiscalCode).toBe('14399840');
  });

  it('normalises cedilla to comma-below before storing', async () => {
    const res = await put({ ...VALID_BODY, legalName: 'Consultanţă SRL' });
    expect(res.statusCode).toBe(200);
    expect((await get()).json().legalName).toBe('Consultanță SRL');
    expect((await companyRow()).legal_name).toBe('Consultanță SRL');
  });

  it('rejects a CUI with a wrong check digit and accepts a 13-digit CNP-format fiscal code', async () => {
    const bad = await put({ ...VALID_BODY, fiscalCode: '14399841' });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('validation_error');
    expect((await companyRow()).fiscal_code).toBe('14399840');

    const cnp = await put({ ...VALID_BODY, fiscalCode: '1800101221144' });
    expect(cnp.statusCode).toBe(200);
    expect((await get()).json().fiscalCode).toBe('1800101221144');
    const restore = await put(VALID_BODY);
    expect(restore.statusCode).toBe(200);
  });

  it('rejects a sector outside Bucharest, a Bucharest address without a sector and an unknown county', async () => {
    const outside = await put(withAddress({ countyCode: 'CJ', sector: 2 }));
    expect(outside.statusCode).toBe(400);
    const missing = await put({ ...VALID_BODY, address: { ...VALID_BODY.address, sector: undefined } });
    expect(missing.statusCode).toBe(400);
    const unknown = await put(withAddress({ countyCode: 'XX', sector: undefined }));
    expect(unknown.statusCode).toBe(400);
    const cluj = await put(withAddress({ countyCode: 'CJ', sector: undefined, city: 'Cluj-Napoca' }));
    expect(cluj.statusCode).toBe(200);
    const restore = await put(VALID_BODY);
    expect(restore.statusCode).toBe(200);
  });

  it('rejects fiscalLockDate, entityType and any unknown key with 400 and leaves the row unchanged', async () => {
    const before = await companyRow();
    for (const extra of [{ fiscalLockDate: '2026-06-30' }, { entityType: 'pfa' }, { isAdmin: true }]) {
      const res = await put({ ...VALID_BODY, ...extra });
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('validation_error');
    }
    const unknownInAddress = await put(withAddress({ lat: '44.4' }));
    expect(unknownInAddress.statusCode).toBe(400);
    const after = await companyRow();
    expect(after).toEqual(before);
    expect(after.fiscal_lock_date).toBeNull();
  });

  it('rejects a five-digit postal code', async () => {
    const res = await put(withAddress({ postalCode: '12345' }));
    expect(res.statusCode).toBe(400);
  });

  it('a failed PUT writes no audit row', async () => {
    const before = (await auditRows()).length;
    const res = await put({ ...VALID_BODY, fiscalCode: '14399841' });
    expect(res.statusCode).toBe(400);
    expect((await auditRows()).length).toBe(before);
  });

  it('never stores a CNP-format fiscal code in clear text in the audit trail', async () => {
    const res = await put({ ...VALID_BODY, fiscalCode: '1800101221144' });
    expect(res.statusCode).toBe(200);
    const rows = await auditRows();
    const last = rows[rows.length - 1]!;
    expect(JSON.stringify(last.payload)).not.toContain('1800101221144');
    const restore = await put(VALID_BODY);
    expect(restore.statusCode).toBe(200);
  });
});
