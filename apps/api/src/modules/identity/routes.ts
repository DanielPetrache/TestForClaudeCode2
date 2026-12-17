import { ErrorResponse } from '@bh/contracts/errors';
import {
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  MeResponse,
  RefreshRequest,
  RefreshResponse,
} from '@bh/contracts/auth';
import { and, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { companyMembers, users } from '../../db/schema/identity';
import { signAccessToken } from '../../platform/auth/jwt';
import { dummyVerify, verifyPassword } from '../../platform/auth/password';
import { requireCtx } from '../../platform/auth/context';
import { issueRefreshToken, revokeRefreshFamily, rotateRefreshToken } from '../../platform/auth/refresh-tokens';
import { AppError } from '../../platform/http/errors';

const normalizeEmail = (value: unknown): string => (typeof value === 'string' ? value.trim().toLowerCase() : '');

const invalidCredentials = (): AppError => new AppError('invalid_credentials', 401, 'invalid email or password');

/** Public identity routes: reachable without a token. There is no signup route (D-09). */
export const publicIdentityRoutes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.post(
    '/auth/login',
    {
      schema: { body: LoginRequest, response: { 200: LoginResponse, 401: ErrorResponse } },
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '1 minute',
          // preHandler, so the key can use the parsed body (T-1-02)
          hook: 'preHandler',
          keyGenerator: (req) => `${req.ip}:${normalizeEmail((req.body as { email?: unknown } | undefined)?.email)}`,
        },
      },
    },
    async (req) => {
      const { db, config, now } = app.deps;
      const email = normalizeEmail(req.body.email);

      const [user] = await db
        .select({ id: users.id, email: users.email, passwordHash: users.passwordHash, isActive: users.isActive })
        .from(users)
        .where(eq(sql`lower(${users.email})`, email))
        .limit(1);

      if (!user) {
        await dummyVerify(req.body.password);
        throw invalidCredentials();
      }
      const passwordOk = await verifyPassword(user.passwordHash, req.body.password);
      if (!passwordOk || !user.isActive) throw invalidCredentials();

      const [membership] = await db
        .select({ companyId: companyMembers.companyId })
        .from(companyMembers)
        .where(and(eq(companyMembers.userId, user.id), eq(companyMembers.role, 'owner')))
        .limit(1);
      if (!membership) throw invalidCredentials();

      const issuedAt = now();
      const { token, expiresAt } = await signAccessToken({ sub: user.id, cid: membership.companyId }, config, issuedAt);
      const refresh = await issueRefreshToken(db, user.id, issuedAt);
      return {
        accessToken: token,
        accessTokenExpiresAt: expiresAt.toISOString(),
        refreshToken: refresh.token,
        refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
        user: { id: user.id, email: user.email },
        companyId: membership.companyId,
      };
    },
  );

  typed.post(
    '/auth/refresh',
    {
      schema: { body: RefreshRequest, response: { 200: RefreshResponse, 401: ErrorResponse } },
      // 30 per minute per IP (T-1-20); the default key is req.ip
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { db, config, now } = app.deps;
      const at = now();
      const rotated = await rotateRefreshToken(db, req.body.refreshToken, at);
      const { token, expiresAt } = await signAccessToken({ sub: rotated.userId, cid: rotated.companyId }, config, at);
      return {
        accessToken: token,
        accessTokenExpiresAt: expiresAt.toISOString(),
        refreshToken: rotated.token,
        refreshTokenExpiresAt: rotated.expiresAt.toISOString(),
      };
    },
  );
};

/** Identity routes inside the protected scope (authPlugin already ran). */
export const protectedIdentityRoutes: FastifyPluginAsync = async (app) => {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get('/me', { schema: { response: { 200: MeResponse } } }, async (req) => {
    const ctx = requireCtx(req);
    const [row] = await app.deps.db
      .select({ id: users.id, email: users.email, role: companyMembers.role })
      .from(companyMembers)
      .innerJoin(users, eq(users.id, companyMembers.userId))
      .where(and(eq(companyMembers.userId, ctx.userId), eq(companyMembers.companyId, ctx.companyId)))
      .limit(1);
    if (!row) throw new AppError('unauthorized', 401, 'authentication required');
    return { user: { id: row.id, email: row.email }, companyId: ctx.companyId, role: 'owner' as const };
  });

  typed.post(
    '/auth/logout',
    { schema: { body: LogoutRequest, response: { 204: z.null(), 401: ErrorResponse } } },
    async (req, reply) => {
      requireCtx(req);
      const { db, now } = app.deps;
      await revokeRefreshFamily(db, req.body.refreshToken, now());
      return reply.code(204).send(null);
    },
  );
};
