import { and, eq } from 'drizzle-orm';
import fp from 'fastify-plugin';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { companyMembers, users } from '../../db/schema/identity';
import { unauthorized } from '../http/errors';
import { verifyAccessToken } from './jwt';

/**
 * JWT + membership check as an onRequest hook (runs before body validation, so an unauthenticated
 * request gets 401, never 400).
 *
 * Wrapped with fastify-plugin so the hook is applied to the scope that REGISTERS it (the protected
 * /v1 scope) and to every module plugin registered after it in that scope. Without the wrapper the
 * hook would stay inside authPlugin's own context and the sibling routes would be unauthenticated.
 * It does not leak further: the protected scope is itself an encapsulated context, so the public
 * routes (/health, /ready, /v1/auth/login) never see it.
 */
const authPluginImpl: FastifyPluginAsync = async (app) => {
  app.decorateRequest('ctx', null);

  app.addHook('onRequest', async (req) => {
    const header = req.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) throw unauthorized();
    const token = header.slice('Bearer '.length).trim();
    if (token.length === 0) throw unauthorized();

    const { config, db, now } = app.deps;
    const claims = await verifyAccessToken(token, config, now());
    if (!z.uuid().safeParse(claims.sub).success || !z.uuid().safeParse(claims.cid).success) throw unauthorized();

    const [membership] = await db
      .select({ userId: companyMembers.userId, companyId: companyMembers.companyId })
      .from(companyMembers)
      .innerJoin(users, eq(users.id, companyMembers.userId))
      .where(
        and(eq(companyMembers.userId, claims.sub), eq(companyMembers.companyId, claims.cid), eq(users.isActive, true)),
      )
      .limit(1);
    if (!membership) throw unauthorized();

    req.ctx = { userId: membership.userId, companyId: membership.companyId };
  });
};

export const authPlugin = fp(authPluginImpl, { name: 'bh-auth' });
