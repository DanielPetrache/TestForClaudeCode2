import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

// Fiscal dates must never shift through a JS Date: return DATE (OID 1082) as the raw 'YYYY-MM-DD' string.
// NUMERIC (OID 1700) stays a string by default, so money never becomes a JS number.
pg.types.setTypeParser(1082, (value: string) => value);

export type Db = NodePgDatabase;
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | DbTx;

export function createDb(connectionString: string, opts: { max?: number } = {}): { pool: pg.Pool; db: Db } {
  const pool = new pg.Pool({ connectionString, ...(opts.max !== undefined ? { max: opts.max } : {}) });
  const db = drizzle(pool);
  return { pool, db };
}
