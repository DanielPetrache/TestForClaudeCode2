import type { FastifyInstance } from 'fastify';
import { LoginResponse } from '@bh/contracts/auth';
import { seedOwner } from '../../src/cli/seed-owner';
import type { AppConfig } from '../../src/config';
import type { Db } from '../../src/db/client';
import { companies, companyMembers, users } from '../../src/db/schema/identity';
import { hashPassword } from '../../src/platform/auth/password';
import { signAccessToken } from '../../src/platform/auth/jwt';

export const OWNER_EMAIL = 'owner@example.test';
export const OWNER_PASSWORD = 'correct horse battery staple';

export interface SeededOwner {
  accessToken: string;
  refreshToken: string;
  userId: string;
  companyId: string;
  email: string;
  password: string;
}

/** Seeds the known test owner (through the production seed) and logs in over HTTP. */
export async function seedAndLogin(app: FastifyInstance, db: Db): Promise<SeededOwner> {
  const seeded = await seedOwner(db, {
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    companyName: 'Test PFA',
  });
  const res = await app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    payload: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
  });
  if (res.statusCode !== 200) {
    throw new Error(`seedAndLogin: login failed with status ${res.statusCode}`);
  }
  const body = LoginResponse.parse(res.json());
  return {
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    userId: seeded.userId,
    companyId: seeded.companyId,
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
  };
}

/**
 * Inserts a second, unrelated tenant (company, user, owner membership) straight into the database
 * and returns a signed access token for it. Later plans use it for cross-company isolation tests.
 */
export async function createSecondTenant(
  db: Db,
  config: AppConfig,
): Promise<{ accessToken: string; userId: string; companyId: string }> {
  const passwordHash = await hashPassword('another correct horse battery');
  const created = await db.transaction(async (tx) => {
    const [company] = await tx.insert(companies).values({ legalName: 'Second Tenant PFA' }).returning({ id: companies.id });
    const [user] = await tx
      .insert(users)
      .values({ email: 'second@example.test', passwordHash })
      .returning({ id: users.id });
    if (!company || !user) throw new Error('createSecondTenant: insert returned no row');
    await tx.insert(companyMembers).values({ userId: user.id, companyId: company.id, role: 'owner' });
    return { userId: user.id, companyId: company.id };
  });
  const { token } = await signAccessToken({ sub: created.userId, cid: created.companyId }, config, new Date());
  return { accessToken: token, ...created };
}
