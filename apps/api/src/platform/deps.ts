import type pg from 'pg';
import type { AppConfig } from '../config';
import type { Db } from '../db/client';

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
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
  }
}
