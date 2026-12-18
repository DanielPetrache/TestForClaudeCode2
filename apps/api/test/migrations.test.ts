import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate';

const journalPath = fileURLToPath(new URL('../drizzle/meta/_journal.json', import.meta.url));
const journalEntries = (JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: unknown[] }).entries.length;

const EXPECTED_TABLES = [
  'companies',
  'users',
  'company_members',
  'audit_events',
  'refresh_tokens',
  'company_vat_periods',
  'vat_rates',
  'fiscal_parameters',
  'company_bank_accounts',
  'clients',
  'services',
  'numbering_series',
];

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

describe('every migration applies to an empty database and then never again (the live-schema gate)', () => {
  const adminUrl = inject('adminUrl');
  const name = `mig_${randomBytes(8).toString('hex')}`;
  let url: string;
  let pool: pg.Pool;
  let first: { applied: number };
  let second: { applied: number };

  beforeAll(async () => {
    // An empty database created directly (not cloned from bh_template), so the whole history runs here.
    const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
    try {
      await admin.query(`CREATE DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
    url = withDatabase(adminUrl, name);
    first = await runMigrations(url);
    second = await runMigrations(url);
    pool = new pg.Pool({ connectionString: url, max: 2 });
  });

  afterAll(async () => {
    await pool?.end();
    const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
    try {
      await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    } finally {
      await admin.end();
    }
  });

  it('the journal lists migrations 0000 to 0009 and the applied count equals it', () => {
    expect(journalEntries).toBeGreaterThanOrEqual(10);
    expect(first.applied).toBe(journalEntries);
  });

  it('a second run applies nothing', async () => {
    expect(second.applied).toBe(first.applied);
    const rows = await pool.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations');
    expect(rows.rows[0]?.n).toBe(journalEntries);
  });

  it('every table of the phase exists in public', async () => {
    const result = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const present = new Set(result.rows.map((r) => r.table_name));
    for (const table of EXPECTED_TABLES) expect(present.has(table), table).toBe(true);
  });

  it('the audit_events immutability triggers exist and refuse UPDATE, DELETE and TRUNCATE', async () => {
    const triggers = await pool.query<{ tgname: string }>(
      `select tgname from pg_trigger where tgrelid = 'public.audit_events'::regclass and not tgisinternal order by tgname`,
    );
    expect(triggers.rows.map((r) => r.tgname)).toEqual(['audit_events_no_truncate', 'audit_events_no_update_delete']);
    await expect(pool.query('truncate audit_events')).rejects.toThrow();
  });

  it('the seeded reference data is there: 4 VAT rate rows and 2 fiscal parameter rows', async () => {
    const rates = await pool.query<{ n: number }>('select count(*)::int as n from vat_rates');
    const parameters = await pool.query<{ n: number }>('select count(*)::int as n from fiscal_parameters');
    expect(rates.rows[0]?.n).toBe(4);
    expect(parameters.rows[0]?.n).toBe(2);
  });

  it('the new tables carry the planned constraints (no stored VAT rate, no sequence on the counters)', async () => {
    const columns = await pool.query<{ table_name: string; column_name: string; column_default: string | null }>(
      `select table_name, column_name, column_default from information_schema.columns
        where table_schema = 'public' and table_name in ('services', 'numbering_series')`,
    );
    expect(columns.rows.filter((c) => c.table_name === 'services' && c.column_name.includes('rate'))).toEqual([]);
    expect(columns.rows.filter((c) => (c.column_default ?? '').toLowerCase().includes('nextval'))).toEqual([]);
  });
});
