import type pg from 'pg';
import type { AppConfig } from '../config';
import type { Db } from '../db/client';
import type { JobRunner } from './jobs/runner';

/**
 * Everything the app needs from the outside world. Later plans extend this interface by
 * declaration merging (`declare module '../platform/deps' { interface AppDeps { ... } }`).
 */
export interface AppDeps {
  config: AppConfig;
  db: Db;
  pool: pg.Pool;
  now: () => Date;
  logStream?: { write(line: string): void };
  /** pg-boss runner; app.close() stops it. Absent in tests that do not need jobs. */
  jobs?: JobRunner;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
  }
}
