import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { companyMembers, refreshTokens, users } from '../../db/schema/identity';
import { recordAudit } from '../audit/record';
import { unauthorized } from '../http/errors';

/** Refresh token lifetime: 30 days (D-10). */
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Issues a refresh token (32 random bytes, base64url) and stores only its SHA-256 hex. */
export async function issueRefreshToken(
  tx: DbOrTx,
  userId: string,
  now: Date,
  familyId: string = randomUUID(),
): Promise<{ token: string; expiresAt: Date; familyId: string }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + REFRESH_TTL_MS);
  await tx.insert(refreshTokens).values({
    familyId,
    userId,
    tokenHash: hashToken(token),
    issuedAt: now,
    expiresAt,
  });
  return { token, expiresAt, familyId };
}

type RotationOutcome =
  | { kind: 'rotated'; userId: string; companyId: string; token: string; expiresAt: Date }
  | { kind: 'rejected' };

/**
 * Exchanges a refresh token for its successor in one transaction. The row is locked with
 * SELECT ... FOR UPDATE, so two simultaneous requests with the same token are serialised: the
 * second sees the rotated row and is treated as reuse. There is no grace window (RESEARCH A14):
 * the phone must single-flight refresh calls (Phase 3).
 *
 * Reuse of an already-rotated token revokes the whole family and is audited; the revocation is
 * committed before the 401 is thrown.
 */
export async function rotateRefreshToken(
  db: Db,
  presented: string,
  now: Date,
): Promise<{ userId: string; companyId: string; token: string; expiresAt: Date }> {
  const outcome = await db.transaction(async (tx): Promise<RotationOutcome> => {
    const [row] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashToken(presented)))
      .for('update')
      .limit(1);
    if (!row) return { kind: 'rejected' };
    if (row.revokedAt !== null || row.expiresAt.getTime() <= now.getTime()) return { kind: 'rejected' };

    const [membership] = await tx
      .select({ companyId: companyMembers.companyId, isActive: users.isActive })
      .from(companyMembers)
      .innerJoin(users, eq(users.id, companyMembers.userId))
      .where(and(eq(companyMembers.userId, row.userId), eq(companyMembers.role, 'owner')))
      .limit(1);

    if (row.rotatedAt !== null) {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
      if (membership) {
        await recordAudit(
          tx,
          { companyId: membership.companyId, userId: row.userId },
          {
            action: 'auth.refresh_reuse_detected',
            entityType: 'refresh_token',
            entityId: row.familyId,
            payload: { familyId: row.familyId },
          },
        );
      }
      return { kind: 'rejected' };
    }

    if (!membership || !membership.isActive) return { kind: 'rejected' };

    await tx.update(refreshTokens).set({ rotatedAt: now }).where(eq(refreshTokens.id, row.id));
    const successor = await issueRefreshToken(tx, row.userId, now, row.familyId);
    return {
      kind: 'rotated',
      userId: row.userId,
      companyId: membership.companyId,
      token: successor.token,
      expiresAt: successor.expiresAt,
    };
  });

  if (outcome.kind === 'rejected') throw unauthorized();
  return { userId: outcome.userId, companyId: outcome.companyId, token: outcome.token, expiresAt: outcome.expiresAt };
}

/** Revokes every row of the presented token's family (logout). An unknown token is a no-op. */
export async function revokeRefreshFamily(db: Db, presented: string, now: Date): Promise<void> {
  const [row] = await db
    .select({ familyId: refreshTokens.familyId })
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, hashToken(presented)))
    .limit(1);
  if (!row) return;
  await db
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(and(eq(refreshTokens.familyId, row.familyId), isNull(refreshTokens.revokedAt)));
}
