import { sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OwnerAlreadyExistsError, seedOwner } from '../src/cli/seed-owner';
import { verifyPassword } from '../src/platform/auth/password';
import { createTestDatabase, type TestDatabase } from './helpers/db';

const INPUT = { email: 'Owner@Example.TEST', password: 'correct horse battery staple', companyName: '  Popescu Ion PFA  ' };

describe('seedOwner (D-09)', () => {
  let database: TestDatabase;

  beforeEach(async () => {
    database = await createTestDatabase();
  });

  afterEach(async () => {
    await database.drop();
  });

  async function counts(): Promise<{ users: number; companies: number; members: number }> {
    const result = await database.db.execute<{ users: number; companies: number; members: number }>(
      sql`select (select count(*)::int from users) as users,
                 (select count(*)::int from companies) as companies,
                 (select count(*)::int from company_members) as members`,
    );
    const row = result.rows[0];
    if (!row) throw new Error('no count row');
    return row;
  }

  it('creates exactly one user, one company and one owner membership', async () => {
    const seeded = await seedOwner(database.db, INPUT);
    expect(await counts()).toEqual({ users: 1, companies: 1, members: 1 });

    const user = (
      await database.db.execute<{ id: string; email: string; password_hash: string; is_active: boolean }>(
        sql`select id, email, password_hash, is_active from users`,
      )
    ).rows[0];
    expect(user?.id).toBe(seeded.userId);
    expect(user?.email).toBe('owner@example.test');
    expect(user?.is_active).toBe(true);
    expect(user?.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(user?.password_hash).not.toContain(INPUT.password);
    expect(await verifyPassword(user?.password_hash ?? '', INPUT.password)).toBe(true);

    const company = (
      await database.db.execute<{ id: string; legal_name: string; entity_type: string }>(
        sql`select id, legal_name, entity_type from companies`,
      )
    ).rows[0];
    expect(company?.id).toBe(seeded.companyId);
    expect(company?.legal_name).toBe('Popescu Ion PFA');
    expect(company?.entity_type).toBe('pfa');

    const member = (
      await database.db.execute<{ user_id: string; company_id: string; role: string }>(
        sql`select user_id, company_id, role from company_members`,
      )
    ).rows[0];
    expect(member).toEqual({ user_id: seeded.userId, company_id: seeded.companyId, role: 'owner' });
  });

  it('a second run throws OwnerAlreadyExistsError and changes nothing', async () => {
    await seedOwner(database.db, INPUT);
    await expect(seedOwner(database.db, { ...INPUT, email: 'someone.else@example.test' })).rejects.toBeInstanceOf(
      OwnerAlreadyExistsError,
    );
    expect(await counts()).toEqual({ users: 1, companies: 1, members: 1 });
  });

  it('two concurrent seeds create exactly one owner', async () => {
    const results = await Promise.allSettled([
      seedOwner(database.db, INPUT),
      seedOwner(database.db, { ...INPUT, email: 'other@example.test' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(OwnerAlreadyExistsError);
    expect(await counts()).toEqual({ users: 1, companies: 1, members: 1 });
  });

  it('rejects a weak password, a bad email or an empty company name without writing anything or echoing the password', async () => {
    const weak = { ...INPUT, password: 'short-pw-1' };
    const failure = await seedOwner(database.db, weak).then(
      () => null,
      (err: unknown) => err,
    );
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain(weak.password);
    await expect(seedOwner(database.db, { ...INPUT, email: 'not-an-email' })).rejects.toThrow();
    await expect(seedOwner(database.db, { ...INPUT, companyName: '   ' })).rejects.toThrow();
    await expect(seedOwner(database.db, { ...INPUT, companyName: 'x'.repeat(201) })).rejects.toThrow();
    expect(await counts()).toEqual({ users: 0, companies: 0, members: 0 });
  });
});
