import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';
import { createDb, type Db } from '../../src/db/client';

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface TestDatabase {
  url: string;
  pool: pg.Pool;
  db: Db;
  drop(): Promise<void>;
}

/** Clones the migrated bh_template into a fresh, private database. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const adminUrl = inject('adminUrl');
  const name = `t_${randomBytes(8).toString('hex')}`;
  const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        await admin.query(`CREATE DATABASE "${name}" TEMPLATE bh_template`);
        break;
      } catch (err) {
        // 55006 object_in_use: another test file is cloning the template right now
        const code = (err as { code?: string }).code;
        if (code !== '55006' || attempt >= 20) throw err;
        await sleep(250);
      }
    }
  } finally {
    await admin.end();
  }

  const url = withDatabase(adminUrl, name);
  const { pool, db } = createDb(url, { max: 5 });
  return {
    url,
    pool,
    db,
    async drop() {
      await pool.end();
      const dropper = new pg.Pool({ connectionString: adminUrl, max: 1 });
      try {
        await dropper.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      } finally {
        await dropper.end();
      }
    },
  };
}
