import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from './helpers/db';

/** Tables that legitimately carry no company_id (RESEARCH Pattern 5). */
const TENANCY_ALLOW_LIST = new Set(['companies', 'users', 'refresh_tokens', 'vat_rates', 'fiscal_parameters']);

interface TableRow {
  table_name: string;
  has_company_id: boolean;
  has_company_fk: boolean;
}

async function listTables(pool: pg.Pool): Promise<TableRow[]> {
  const result = await pool.query<TableRow>(
    `select c.relname as table_name,
            exists (select 1 from pg_attribute a
                     where a.attrelid = c.oid and a.attname = 'company_id' and a.attnotnull and not a.attisdropped) as has_company_id,
            exists (select 1 from pg_constraint con
                      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
                     where con.contype = 'f' and con.conrelid = c.oid
                       and con.confrelid = 'public.companies'::regclass and a.attname = 'company_id') as has_company_fk
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
      order by c.relname`,
  );
  return result.rows;
}

export async function findTenancyViolations(pool: pg.Pool): Promise<string[]> {
  const tables = await listTables(pool);
  return tables
    .filter((t) => !TENANCY_ALLOW_LIST.has(t.table_name))
    .filter((t) => !t.has_company_id || !t.has_company_fk)
    .map((t) => t.table_name);
}

export async function findFloatColumns(pool: pg.Pool): Promise<string[]> {
  const result = await pool.query<{ table_name: string; column_name: string }>(
    `select table_name, column_name from information_schema.columns
      where table_schema = 'public' and data_type in ('real', 'double precision')
      order by table_name, column_name`,
  );
  return result.rows.map((r) => `${r.table_name}.${r.column_name}`);
}

describe('schema invariants over the live migrated schema', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.drop();
  });

  it('the public schema has base tables (the check is not vacuous)', async () => {
    const tables = await listTables(database.pool);
    expect(tables.length).toBeGreaterThanOrEqual(3);
  });

  it('every table outside the allow-list has company_id NOT NULL referencing companies(id)', async () => {
    expect(await findTenancyViolations(database.pool)).toEqual([]);
    const members = (await listTables(database.pool)).find((t) => t.table_name === 'company_members');
    expect(members).toMatchObject({ has_company_id: true, has_company_fk: true });
  });

  it('no column uses real or double precision (money and VAT stay decimal)', async () => {
    expect(await findFloatColumns(database.pool)).toEqual([]);
  });

  it('the checks do detect a table without company_id and a float column', async () => {
    await database.pool.query('create table bad_table (id int primary key, ratio double precision)');
    try {
      expect(await findTenancyViolations(database.pool)).toEqual(['bad_table']);
      expect(await findFloatColumns(database.pool)).toEqual(['bad_table.ratio']);
    } finally {
      await database.pool.query('drop table bad_table');
    }
  });
});
