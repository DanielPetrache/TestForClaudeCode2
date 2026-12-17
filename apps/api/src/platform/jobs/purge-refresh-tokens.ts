import { lt, or } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { refreshTokens } from '../../db/schema/identity';

const GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes refresh tokens that expired or were revoked more than one day before `now`.
 * Returns the number of deleted rows.
 */
export async function purgeRefreshTokens(db: Db, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - GRACE_MS);
  const deleted = await db
    .delete(refreshTokens)
    .where(or(lt(refreshTokens.expiresAt, cutoff), lt(refreshTokens.revokedAt, cutoff)))
    .returning({ id: refreshTokens.id });
  return deleted.length;
}
