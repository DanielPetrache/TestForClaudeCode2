import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedOwner } from '../src/cli/seed-owner';
import { FORBIDDEN_AUDIT_KEYS, pickFields, recordAudit } from '../src/platform/audit/record';
import { createTestDatabase, type TestDatabase } from './helpers/db';

interface AuditRow {
  company_id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  request_id: string | null;
  payload: Record<string, unknown>;
}

describe('audit trail (BASE-04)', () => {
  let database: TestDatabase;
  let actor: { companyId: string; userId: string };

  async function rows(action?: string): Promise<AuditRow[]> {
    const where = action ? sql`where action = ${action}` : sql``;
    const result = await database.db.execute<AuditRow>(
      sql`select company_id, actor_user_id, action, entity_type, entity_id, request_id, payload from audit_events ${where}`,
    );
    return result.rows;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    const seeded = await seedOwner(database.db, {
      email: 'owner@example.test',
      password: 'correct horse battery staple',
      companyName: 'Test PFA',
    });
    actor = { companyId: seeded.companyId, userId: seeded.userId };
  });

  afterAll(async () => {
    await database.drop();
  });

  it('recordAudit in a committed transaction leaves exactly one row with every column filled', async () => {
    const entityId = crypto.randomUUID();
    await database.db.transaction(async (tx) => {
      await recordAudit(
        tx,
        actor,
        { action: 'test.committed', entityType: 'thing', entityId, payload: { before: { name: 'a' }, after: { name: 'b' } } },
        'req-1',
      );
    });
    const found = await rows('test.committed');
    expect(found).toHaveLength(1);
    expect(found[0]).toEqual({
      company_id: actor.companyId,
      actor_user_id: actor.userId,
      action: 'test.committed',
      entity_type: 'thing',
      entity_id: entityId,
      request_id: 'req-1',
      payload: { before: { name: 'a' }, after: { name: 'b' } },
    });
  });

  it('recordAudit in a transaction that throws afterwards leaves no row', async () => {
    await expect(
      database.db.transaction(async (tx) => {
        await recordAudit(tx, actor, { action: 'test.rolled-back', entityType: 'thing', entityId: null });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await rows('test.rolled-back')).toHaveLength(0);
  });

  it('UPDATE on audit_events fails with "audit_events is append-only"', async () => {
    await expect(database.pool.query(`update audit_events set action = 'x'`)).rejects.toThrow('audit_events is append-only');
  });

  it('DELETE on audit_events fails with "audit_events is append-only"', async () => {
    await expect(database.pool.query('delete from audit_events')).rejects.toThrow('audit_events is append-only');
  });

  it('TRUNCATE on audit_events fails with "audit_events is append-only"', async () => {
    await expect(database.pool.query('truncate audit_events')).rejects.toThrow('audit_events is append-only');
  });

  it('refuses a forbidden key nested at any depth and writes nothing', async () => {
    const before = (await rows()).length;
    await expect(
      database.db.transaction(async (tx) => {
        await recordAudit(tx, actor, {
          action: 'test.forbidden',
          entityType: 'thing',
          entityId: null,
          payload: { before: { password: 'x' } },
        });
      }),
    ).rejects.toThrow(/password/);
    expect((await rows()).length).toBe(before);
  });

  it.each(['cnp', 'token', 'refreshToken', 'tokenHash', 'passwordHash', 'Password', 'CNP'])(
    'rejects the key %s inside an array element',
    async (key) => {
      await expect(
        database.db.transaction(async (tx) => {
          await recordAudit(tx, actor, {
            action: 'test.forbidden',
            entityType: 'thing',
            entityId: null,
            payload: { list: [{ ok: 1 }, { nested: { [key]: 'secret' } }] },
          });
        }),
      ).rejects.toThrow();
      expect(await rows('test.forbidden')).toHaveLength(0);
    },
  );

  it('FORBIDDEN_AUDIT_KEYS holds the lower-case secret key names', () => {
    for (const key of ['password', 'passwordhash', 'token', 'refreshtoken', 'tokenhash', 'cnp']) {
      expect(FORBIDDEN_AUDIT_KEYS.has(key)).toBe(true);
    }
  });

  it('pickFields copies only the allow-listed keys', () => {
    const source = { id: 1, name: 'a', passwordHash: 'h' };
    expect(pickFields(source, ['id', 'name'])).toEqual({ id: 1, name: 'a' });
  });

  it('seedOwner wrote one owner.seeded event with payload {email} in the seed transaction', async () => {
    const seeded = await rows('owner.seeded');
    expect(seeded).toHaveLength(1);
    expect(seeded[0]).toMatchObject({
      company_id: actor.companyId,
      actor_user_id: actor.userId,
      entity_type: 'user',
      entity_id: actor.userId,
      payload: { email: 'owner@example.test' },
    });
  });
});
