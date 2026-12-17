import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../src/db/migrate';

let server: EmbeddedPostgres | undefined;
let dataDir: string | undefined;

declare module 'vitest' {
  export interface ProvidedContext {
    adminUrl: string;
  }
}

function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  return u.toString();
}

/**
 * Boots a real PostgreSQL (embedded-postgres 18.7, or the server named by TEST_DATABASE_URL),
 * migrates a template database with the production migrator, and provides the admin URL.
 * Every test file clones the template into its own database (see helpers/db.ts).
 */
export async function setup(project: TestProject): Promise<void> {
  let adminUrl = process.env.TEST_DATABASE_URL;
  if (!adminUrl) {
    const port = Number(process.env.TEST_PG_PORT ?? 54340);
    dataDir = mkdtempSync(join(tmpdir(), 'bh-pg-'));
    server = new EmbeddedPostgres({
      databaseDir: dataDir,
      user: 'postgres',
      password: 'pw',
      port,
      persistent: false,
      // UTF8 explicitly: on Windows initdb defaults to WIN1252, which cannot store Romanian comma-below letters (U+0218-U+021B).
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => {},
      onError: () => {},
    });
    await server.initialise();
    await server.start();
    adminUrl = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
  }

  const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
  try {
    await admin.query('DROP DATABASE IF EXISTS bh_template WITH (FORCE)');
    await admin.query('CREATE DATABASE bh_template');
  } finally {
    await admin.end();
  }
  // runMigrations closes its own pool, so the template has no open sessions when it is cloned.
  await runMigrations(withDatabase(adminUrl, 'bh_template'));

  project.provide('adminUrl', adminUrl);
}

export async function teardown(): Promise<void> {
  await server?.stop();
  server = undefined;
  if (dataDir) {
    try {
      rmSync(dataDir, { recursive: true, force: true });
    } catch {
      // best effort: the OS temp directory is cleaned up eventually
    }
    dataDir = undefined;
  }
}
