import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedOwner } from '../src/cli/seed-owner';
import { createDb } from '../src/db/client';
import { allocateNumber } from '../src/modules/numbering/allocate';
import { createSeries } from '../src/modules/numbering/service';
import type { CompanyContext } from '../src/platform/auth/context';
import { createTestDatabase, type TestDatabase } from './helpers/db';

const PARTIES = 20;

/**
 * A one-shot barrier for exactly `parties` arrivals. The last arrival runs `onLast` (while every
 * other transaction is still open and waiting) before the gate opens. It rejects after `timeoutMs`
 * naming how many arrived, so a connection pool smaller than `parties` fails the test instead of
 * silently serialising the transactions.
 */
function barrier(parties: number, timeoutMs: number) {
  let arrived = 0;
  let open!: () => void;
  let fail!: (error: Error) => void;
  const gate = new Promise<void>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  const timer = setTimeout(() => fail(new Error(`only ${arrived} of ${parties} transactions in flight`)), timeoutMs);
  return {
    async arrive(onLast: () => Promise<void>): Promise<void> {
      arrived += 1;
      if (arrived === parties) {
        try {
          await onLast();
          open();
        } catch (err) {
          fail(err instanceof Error ? err : new Error(String(err)));
        } finally {
          clearTimeout(timer);
        }
      }
      return gate;
    },
  };
}

describe('allocateNumber under concurrency (BASE-05, T-1-38)', () => {
  let database: TestDatabase;
  let ctx: CompanyContext;
  const now = new Date('2026-12-17T10:00:00.000Z');

  beforeAll(async () => {
    database = await createTestDatabase();
    const seeded = await seedOwner(database.db, { email: 'owner@example.test', password: 'correct horse battery staple', companyName: 'Test PFA' });
    ctx = { userId: seeded.userId, companyId: seeded.companyId };
  });

  afterAll(async () => {
    await database.drop();
  });

  const nextNumberOf = async (id: string): Promise<number> => {
    const res = await database.db.execute<{ next_number: number }>(sql`select next_number from numbering_series where id = ${id}`);
    return res.rows[0]?.next_number ?? -1;
  };

  it('20 transactions that are really open at the same time get 43..62 with no gap and no duplicate', async () => {
    const series = await createSeries(database.db, ctx, { documentType: 'invoice', prefix: 'ABC', padWidth: 4, lastIssuedNumber: 42 }, now);
    // A dedicated pool of 20 connections: the shared test pool (max 5) would cap the case below 20.
    const { pool, db } = createDb(database.url, { max: 20 });
    try {
      const gate = barrier(PARTIES, 10_000);
      const observed: { activeTransactions: number } = { activeTransactions: 0 };
      const results = await Promise.all(
        Array.from({ length: PARTIES }, () =>
          db.transaction(async (tx) => {
            const pidRow = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
            const pid = pidRow.rows[0]?.pid ?? -1;
            await gate.arrive(async () => {
              const active = await tx.execute<{ n: string }>(
                sql`select count(*)::text as n from pg_stat_activity where datname = current_database() and xact_start is not null`,
              );
              observed.activeTransactions = Number(active.rows[0]?.n);
            });
            const allocated = await allocateNumber(tx, ctx, series.id);
            return { pid, ...allocated };
          }),
        ),
      );

      // The transactions overlapped: 20 open at once on 20 distinct backends.
      expect(observed.activeTransactions).toBeGreaterThanOrEqual(PARTIES);
      expect(new Set(results.map((r) => r.pid)).size).toBe(PARTIES);

      const numbers = results.map((r) => r.number).sort((a, b) => a - b);
      expect(numbers).toEqual(Array.from({ length: PARTIES }, (_, i) => 43 + i));
      expect(new Set(results.map((r) => r.formatted)).size).toBe(PARTIES);
      expect(results.find((r) => r.number === 62)?.formatted).toBe('ABC 0062');
      expect(await nextNumberOf(series.id)).toBe(63);
    } finally {
      await pool.end();
    }
  }, 60_000);

  it('the barrier fails loudly when fewer than 20 transactions can be in flight (pool capped below 20)', async () => {
    const series = await createSeries(database.db, ctx, { documentType: 'invoice', prefix: 'CAP', padWidth: 4, lastIssuedNumber: 0 }, now);
    const { pool, db } = createDb(database.url, { max: 3 });
    try {
      const gate = barrier(PARTIES, 1_500);
      const run = Promise.allSettled(
        Array.from({ length: PARTIES }, () =>
          db.transaction(async (tx) => {
            await gate.arrive(async () => {});
            return allocateNumber(tx, ctx, series.id);
          }),
        ),
      );
      const settled = await run;
      const failures = settled.filter((s): s is PromiseRejectedResult => s.status === 'rejected');
      expect(failures.length).toBeGreaterThan(0);
      expect(String((failures[0] as PromiseRejectedResult).reason)).toMatch(/only \d+ of 20 transactions in flight/);
      expect(await nextNumberOf(series.id)).toBe(1);
    } finally {
      await pool.end();
    }
  }, 60_000);

  it('a rolled-back allocation burns no number: the next committed allocation returns the same one', async () => {
    const series = await createSeries(database.db, ctx, { documentType: 'proforma', prefix: 'RB', padWidth: 3, lastIssuedNumber: 42 }, now);
    await expect(
      database.db.transaction(async (tx) => {
        const allocated = await allocateNumber(tx, ctx, series.id);
        expect(allocated.number).toBe(43);
        throw new Error('invoice insert failed');
      }),
    ).rejects.toThrow('invoice insert failed');
    expect(await nextNumberOf(series.id)).toBe(43);
    const committed = await database.db.transaction((tx) => allocateNumber(tx, ctx, series.id));
    expect(committed).toEqual({ number: 43, formatted: 'RB 043', prefix: 'RB' });
    expect(await nextNumberOf(series.id)).toBe(44);
  });

  it('a second allocation waits for the first transaction to finish (the row lock lasts until commit)', async () => {
    const series = await createSeries(database.db, ctx, { documentType: 'invoice', prefix: 'LCK', padWidth: 4, lastIssuedNumber: 0 }, now);
    let releaseFirst!: () => void;
    const firstMayCommit = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstHolds!: () => void;
    const firstHasLock = new Promise<void>((resolve) => {
      firstHolds = resolve;
    });
    const events: string[] = [];
    const first = database.db.transaction(async (tx) => {
      const a = await allocateNumber(tx, ctx, series.id);
      events.push(`first allocated ${a.number}`);
      firstHolds();
      await firstMayCommit;
      events.push('first commits');
      return a;
    });
    await firstHasLock;
    const second = database.db.transaction(async (tx) => {
      const b = await allocateNumber(tx, ctx, series.id);
      events.push(`second allocated ${b.number}`);
      return b;
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(events).toEqual(['first allocated 1']);
    releaseFirst();
    const [a, b] = await Promise.all([first, second]);
    expect([a.number, b.number]).toEqual([1, 2]);
    expect(events).toEqual(['first allocated 1', 'first commits', 'second allocated 2']);
  });
});
