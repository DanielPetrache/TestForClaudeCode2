import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { createDb, type Db } from '../db/client';
import { companies, companyMembers, users } from '../db/schema/identity';
import { recordAudit } from '../platform/audit/record';
import { hashPassword } from '../platform/auth/password';

export class OwnerAlreadyExistsError extends Error {
  constructor() {
    super('owner already exists; nothing changed');
    this.name = 'OwnerAlreadyExistsError';
  }
}

const SeedInput = z.object({
  email: z.email().max(254),
  password: z.string().min(12).max(1024),
  companyName: z.string().trim().min(1).max(200),
});

/**
 * Creates the one owner: user, company and owner membership in a single transaction (D-09). Refuses
 * when any user exists. Creates no VAT status period and no other fiscal data: the owner enters those.
 */
export async function seedOwner(
  db: Db,
  input: { email: string; password: string; companyName: string },
): Promise<{ userId: string; companyId: string }> {
  const parsed = SeedInput.safeParse(input);
  if (!parsed.success) {
    // Name the invalid fields only; never echo values (the password must not leak into logs).
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || '(root)'))];
    throw new Error(`Invalid owner input: ${fields.join(', ')}`);
  }
  const email = parsed.data.email.toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);

  return db.transaction(async (tx) => {
    // Serialises concurrent seeds: the loser waits, then sees the winner's user.
    await tx.execute(sql`LOCK TABLE users IN EXCLUSIVE MODE`);
    const existing = await tx.execute<{ n: number }>(sql`select count(*)::int as n from users`);
    if ((existing.rows[0]?.n ?? 0) > 0) throw new OwnerAlreadyExistsError();

    const [company] = await tx
      .insert(companies)
      .values({ legalName: parsed.data.companyName, entityType: 'pfa' })
      .returning({ id: companies.id });
    const [user] = await tx.insert(users).values({ email, passwordHash }).returning({ id: users.id });
    if (!company || !user) throw new Error('seed insert returned no row');
    await tx.insert(companyMembers).values({ userId: user.id, companyId: company.id, role: 'owner' });
    await recordAudit(
      tx,
      { companyId: company.id, userId: user.id },
      { action: 'owner.seeded', entityType: 'user', entityId: user.id, payload: { email } },
    );
    return { userId: user.id, companyId: company.id };
  });
}

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  const email = process.env['OWNER_EMAIL'];
  const password = process.env['OWNER_PASSWORD'];
  const companyName = process.env['OWNER_COMPANY_NAME'];
  if (!databaseUrl || !email || !password || !companyName) {
    console.error('Set DATABASE_URL, OWNER_EMAIL, OWNER_PASSWORD and OWNER_COMPANY_NAME.');
    process.exit(2);
  }
  const { pool, db } = createDb(databaseUrl, { max: 2 });
  try {
    await seedOwner(db, { email, password, companyName });
    console.log(`owner created: ${email.toLowerCase()}`);
  } catch (err) {
    if (err instanceof OwnerAlreadyExistsError) {
      console.log('owner already exists; nothing changed');
      process.exitCode = 1;
    } else {
      console.error(err instanceof Error ? err.message : 'seed failed');
      process.exitCode = 2;
    }
  } finally {
    await pool.end();
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  void main();
}
