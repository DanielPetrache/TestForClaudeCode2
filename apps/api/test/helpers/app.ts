import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../../src/app';
import type { AppConfig } from '../../src/config';
import type { Db } from '../../src/db/client';
import type { AppDeps } from '../../src/platform/deps';
import { createTestDatabase } from './db';

export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 0,
    databaseUrl: 'postgres://unused',
    jwtSecret: randomBytes(48).toString('base64'),
    jwtIssuer: 'businesshelper-api',
    jwtAudience: 'businesshelper-app',
    dataEncryptionKey: randomBytes(32),
    runWorker: false,
    anafLookupUrl: 'http://127.0.0.1:1/unused',
    logLevel: 'silent',
    corsOrigins: [],
    trustProxy: false,
    ...overrides,
  };
}

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  pool: pg.Pool;
  close(): Promise<void>;
}

/** Builds a fresh database (cloned from the migrated template) plus an app wired to it. */
export async function buildTestApp(overrides: Partial<AppDeps> = {}): Promise<TestApp> {
  const database = await createTestDatabase();
  const deps: AppDeps = {
    config: testConfig({ databaseUrl: database.url }),
    db: database.db,
    pool: database.pool,
    now: () => new Date(),
    ...overrides,
  };
  const app = await buildApp(deps);
  await app.ready();
  return {
    app,
    db: database.db,
    pool: database.pool,
    async close() {
      await app.close();
      await database.drop();
    },
  };
}
