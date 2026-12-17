import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedOwner } from '../src/cli/seed-owner';
import { refreshTokens } from '../src/db/schema/identity';
import { purgeRefreshTokens } from '../src/platform/jobs/purge-refresh-tokens';
import { QUEUES } from '../src/platform/jobs/queues';
import { createJobRunner, enqueue, type JobRunner } from '../src/platform/jobs/runner';
import { buildTestApp } from './helpers/app';
import { createTestDatabase, type TestDatabase } from './helpers/db';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} } as unknown as Console;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function jobStates(database: TestDatabase, queue: string): Promise<string[]> {
  const result = await database.pool.query<{ state: string }>(`select state from pgboss.job where name = $1`, [queue]);
  return result.rows.map((r) => r.state);
}

describe('pg-boss transactional outbox and workers (ADR 0004)', () => {
  let database: TestDatabase;
  let runner: JobRunner;

  beforeAll(async () => {
    database = await createTestDatabase();
    runner = createJobRunner({ connectionString: database.url, db: database.db, runWorker: true, log: silent });
    await runner.start();
  });

  afterAll(async () => {
    await runner.stop();
    await database.drop();
  });

  it('enqueue inside a transaction that throws leaves no job', async () => {
    await expect(
      database.db.transaction(async (tx) => {
        await enqueue(runner.boss, tx, QUEUES.systemPing, { n: 1 });
        throw new Error('rollback please');
      }),
    ).rejects.toThrow('rollback please');
    await sleep(500);
    expect(await jobStates(database, QUEUES.systemPing)).toHaveLength(0);
  });

  it('enqueue inside a committed transaction leaves one job, and the worker completes it within 15 seconds', async () => {
    let jobId: string | null = null;
    await database.db.transaction(async (tx) => {
      jobId = await enqueue(runner.boss, tx, QUEUES.systemPing, { n: 2 });
    });
    expect(jobId).not.toBeNull();
    expect(await jobStates(database, QUEUES.systemPing)).toHaveLength(1);

    const deadline = Date.now() + 15000;
    let states: string[] = [];
    while (Date.now() < deadline) {
      states = await jobStates(database, QUEUES.systemPing);
      if (states.every((s) => s === 'completed')) break;
      await sleep(250);
    }
    expect(states).toEqual(['completed']);
  });

  it('schedules maintenance.purge-refresh-tokens daily at 03:15 Europe/Bucharest', async () => {
    const schedules = await runner.boss.getSchedules(QUEUES.purgeRefreshTokens);
    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({ name: 'maintenance.purge-refresh-tokens', cron: '15 3 * * *', timezone: 'Europe/Bucharest' });
  });

  it('a restart (stop, then a new runner start on the same database) does not fail', async () => {
    await runner.stop();
    runner = createJobRunner({ connectionString: database.url, db: database.db, runWorker: true, log: silent });
    await expect(runner.start()).resolves.toBeUndefined();
    expect(await runner.boss.getSchedules(QUEUES.purgeRefreshTokens)).toHaveLength(1);
  });
});

describe('purgeRefreshTokens', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.drop();
  });

  it('deletes rows expired or revoked more than 1 day before now and keeps the rest', async () => {
    const owner = await seedOwner(database.db, {
      email: 'owner@example.test',
      password: 'correct horse battery staple',
      companyName: 'Test PFA',
    });
    const now = new Date('2026-12-17T12:00:00.000Z');
    const at = (hoursFromNow: number) => new Date(now.getTime() + hoursFromNow * 3600 * 1000);
    const row = (hash: string, fields: { expiresAt: Date; revokedAt?: Date }) => ({
      familyId: crypto.randomUUID(),
      userId: owner.userId,
      tokenHash: hash,
      expiresAt: fields.expiresAt,
      ...(fields.revokedAt ? { revokedAt: fields.revokedAt } : {}),
    });
    await database.db.insert(refreshTokens).values([
      row('expired-2d', { expiresAt: at(-48) }),
      row('revoked-2d', { expiresAt: at(24 * 30), revokedAt: at(-48) }),
      row('expired-12h', { expiresAt: at(-12) }),
      row('revoked-12h', { expiresAt: at(24 * 30), revokedAt: at(-12) }),
      row('active', { expiresAt: at(24 * 30) }),
    ]);

    expect(await purgeRefreshTokens(database.db, now)).toBe(2);
    const left = await database.db.execute<{ token_hash: string }>(
      sql`select token_hash from refresh_tokens order by token_hash`,
    );
    expect(left.rows.map((r) => r.token_hash)).toEqual(['active', 'expired-12h', 'revoked-12h']);
  });
});

describe('app wiring', () => {
  it('closing the app stops the job runner passed in deps.jobs', async () => {
    const stop = vi.fn(async () => {});
    const jobs = { boss: {} as JobRunner['boss'], start: async () => {}, stop } satisfies JobRunner;
    const ctx = await buildTestApp({ jobs });
    await ctx.close();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
