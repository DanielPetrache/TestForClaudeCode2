import { sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { fromDrizzle, PgBoss } from 'pg-boss';
import type { Db, DbTx } from '../../db/client';
import { purgeRefreshTokens } from './purge-refresh-tokens';
import { QUEUES } from './queues';

export interface JobRunner {
  boss: PgBoss;
  start(): Promise<void>;
  stop(): Promise<void>;
}

export interface JobRunnerOptions {
  connectionString: string;
  db: Db;
  /** Register workers and the cron schedule in this process (RUN_WORKER). */
  runWorker: boolean;
  log: FastifyBaseLogger | Console;
  now?: () => Date;
}

/** 03:15 every day, Europe/Bucharest. */
const PURGE_CRON = '15 3 * * *';
const STOP_TIMEOUT_MS = 10000;

/**
 * pg-boss lifecycle. Startup order (RESEARCH Pattern 3): start() creates or migrates the pgboss
 * schema, createQueue is idempotent and called on every start, then workers and the cron schedule.
 */
export function createJobRunner(opts: JobRunnerOptions): JobRunner {
  const { connectionString, db, runWorker, log } = opts;
  const now = opts.now ?? (() => new Date());
  const boss = new PgBoss(connectionString);
  boss.on('error', (err: unknown) => {
    log.error(`pg-boss error: ${err instanceof Error ? err.message : String(err)}`);
  });

  return {
    boss,
    async start() {
      await boss.start();
      for (const queue of Object.values(QUEUES)) {
        await boss.createQueue(queue);
      }
      if (!runWorker) return;

      await boss.work(QUEUES.systemPing, { pollingIntervalSeconds: 0.5 }, async (jobs) => {
        log.info(`system.ping handled: ${jobs.map((job) => job.id).join(',')}`);
      });
      await boss.work(QUEUES.purgeRefreshTokens, async () => {
        const deleted = await purgeRefreshTokens(db, now());
        log.info(`purged ${deleted} refresh tokens`);
      });
      await boss.schedule(QUEUES.purgeRefreshTokens, PURGE_CRON, {}, { tz: 'Europe/Bucharest' });
    },
    async stop() {
      await boss.stop({ graceful: true, timeout: STOP_TIMEOUT_MS });
    },
  };
}

/**
 * Enqueues a job inside the caller's Drizzle transaction: the job row commits or rolls back with
 * the business change (transactional outbox, ADR 0004). Returns the job id, or null when pg-boss
 * skips the send (for example a singleton key collision).
 */
export function enqueue(boss: PgBoss, tx: DbTx, queue: string, data: object): Promise<string | null> {
  return boss.send(queue, data, { db: fromDrizzle(tx, sql) });
}
