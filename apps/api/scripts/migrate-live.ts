import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { runMigrations } from '../src/db/migrate';

/**
 * Applies every drizzle migration to the live development database and proves the database agrees
 * with the migration journal. The project applies schema changes with generated SQL migrations and
 * the drizzle-orm migrator (never `drizzle-kit push`: the migration files are the reviewed history
 * of a legal-records schema), so this is the push-equivalent step of the schema gate.
 *
 * With DATABASE_URL set it migrates that database. Otherwise it starts a persistent embedded
 * PostgreSQL 18.7 (the same package and version as the tests) whose data directory is
 * apps/api/.data/dev-pg (git-ignored), on DEV_PG_PORT (default 54329), creates the database
 * businesshelper_dev on first use, and stops the server before exiting.
 *
 * Output: `applied=<rows in drizzle.__drizzle_migrations> journal=<entries in drizzle/meta/_journal.json>`.
 * Exit 1 when they differ or when the second consecutive run applied anything. The connection string
 * is never printed.
 */

const DEV_DATABASE = 'businesshelper_dev';
const dataDir = fileURLToPath(new URL('../.data/dev-pg', import.meta.url));
const journalPath = fileURLToPath(new URL('../drizzle/meta/_journal.json', import.meta.url));

function journalEntryCount(): number {
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries?: unknown[] };
  return journal.entries?.length ?? 0;
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

async function ensureDatabase(adminUrl: string): Promise<void> {
  const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
  try {
    const found = await admin.query('select 1 from pg_database where datname = $1', [DEV_DATABASE]);
    if (found.rowCount === 0) await admin.query(`CREATE DATABASE "${DEV_DATABASE}"`);
  } finally {
    await admin.end();
  }
}

async function main(): Promise<number> {
  let server: EmbeddedPostgres | undefined;
  let url = process.env.DATABASE_URL;
  try {
    if (!url) {
      const port = Number(process.env.DEV_PG_PORT ?? 54329);
      mkdirSync(dataDir, { recursive: true });
      server = new EmbeddedPostgres({
        databaseDir: dataDir,
        user: 'postgres',
        password: 'pw',
        port,
        persistent: true,
        // UTF8 explicitly: on Windows initdb defaults to WIN1252, which cannot store Romanian comma-below letters.
        initdbFlags: ['--encoding=UTF8', '--locale=C'],
        onLog: () => {},
        onError: () => {},
      });
      if (!existsSync(`${dataDir}/PG_VERSION`)) await server.initialise();
      await server.start();
      const adminUrl = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
      await ensureDatabase(adminUrl);
      url = withDatabase(adminUrl, DEV_DATABASE);
    }

    const first = await runMigrations(url);
    const second = await runMigrations(url);
    const journal = journalEntryCount();
    console.log(`applied=${second.applied} journal=${journal}`);
    if (second.applied !== journal) {
      console.error('FAIL: the applied migrations differ from the journal');
      return 1;
    }
    if (second.applied !== first.applied) {
      console.error('FAIL: the second consecutive run applied something');
      return 1;
    }
    return 0;
  } finally {
    await server?.stop();
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    // Never print a connection string: only the error message is shown.
    console.error(err instanceof Error ? err.message : 'migrate-live failed');
    process.exitCode = 1;
  });
