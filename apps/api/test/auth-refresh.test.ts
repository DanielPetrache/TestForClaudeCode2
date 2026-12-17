import { createHash } from 'node:crypto';
import { LoginResponse, RefreshResponse } from '@bh/contracts/auth';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { issueRefreshToken, REFRESH_TTL_MS } from '../src/platform/auth/refresh-tokens';
import { buildTestApp, testConfig, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';

const BASE = new Date('2026-12-17T10:00:00.000Z');
const SECOND = 1000;
const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

describe('refresh tokens: rotation, reuse detection, logout (D-10)', () => {
  let clock = BASE;
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp({ now: () => clock });
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  beforeEach(() => {
    clock = BASE;
  });

  const refresh = (refreshToken: string) =>
    ctx.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken } });
  const logout = (refreshToken: string, accessToken?: string) =>
    ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      payload: { refreshToken },
      ...(accessToken ? { headers: { authorization: `Bearer ${accessToken}` } } : {}),
    });
  const freshToken = async (): Promise<string> => (await issueRefreshToken(ctx.db, owner.userId, clock)).token;
  const auditCount = async (action: string): Promise<number> => {
    const result = await ctx.db.execute<{ n: number }>(
      sql`select count(*)::int as n from audit_events where action = ${action}`,
    );
    return result.rows[0]?.n ?? 0;
  };

  it('login returns a refresh token that expires 30 days after issue', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: owner.email, password: owner.password },
    });
    expect(res.statusCode).toBe(200);
    const body = LoginResponse.parse(res.json());
    expect(body.refreshToken.length).toBeGreaterThanOrEqual(43);
    expect(new Date(body.refreshTokenExpiresAt).getTime()).toBe(BASE.getTime() + REFRESH_TTL_MS);
    expect(REFRESH_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it('rotates: R1 gives a new access token and R2; R1 is rejected afterwards', async () => {
    const r1 = await freshToken();
    const res = await refresh(r1);
    expect(res.statusCode).toBe(200);
    const body = RefreshResponse.parse(res.json());
    expect(body.refreshToken).not.toBe(r1);
    expect(new Date(body.refreshTokenExpiresAt).getTime()).toBe(BASE.getTime() + REFRESH_TTL_MS);

    const me = await ctx.app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ companyId: owner.companyId });

    expect((await refresh(r1)).statusCode).toBe(401);
  });

  it('reuse of a rotated token revokes the whole family and writes auth.refresh_reuse_detected', async () => {
    const before = await auditCount('auth.refresh_reuse_detected');
    const r1 = await freshToken();
    const first = await refresh(r1);
    expect(first.statusCode).toBe(200);
    const r2 = RefreshResponse.parse(first.json()).refreshToken;

    expect((await refresh(r1)).statusCode).toBe(401);
    expect((await refresh(r2)).statusCode).toBe(401);
    expect(await auditCount('auth.refresh_reuse_detected')).toBe(before + 1);

    const unrevoked = await ctx.db.execute<{ n: number }>(
      sql`select count(*)::int as n from refresh_tokens where token_hash in (${sha256Hex(r1)}, ${sha256Hex(r2)}) and revoked_at is null`,
    );
    expect(unrevoked.rows[0]?.n).toBe(0);
  });

  it('honours the 30-day expiry boundary: valid at +30d - 1s, rejected at +30d + 1s', async () => {
    const validToken = await freshToken();
    clock = new Date(BASE.getTime() + REFRESH_TTL_MS - SECOND);
    expect((await refresh(validToken)).statusCode).toBe(200);

    clock = BASE;
    const expiredToken = await freshToken();
    clock = new Date(BASE.getTime() + REFRESH_TTL_MS + SECOND);
    const res = await refresh(expiredToken);
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('rejects an unknown token and a malformed body', async () => {
    expect((await refresh('not-a-real-token')).statusCode).toBe(401);
    const extra = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: 'x', userId: 'y' },
    });
    expect(extra.statusCode).toBe(400);
    const tooLong = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      payload: { refreshToken: 'x'.repeat(201) },
    });
    expect(tooLong.statusCode).toBe(400);
  });

  it('logout revokes the refresh token; without an access token it is 401', async () => {
    const token = await freshToken();
    expect((await logout(token)).statusCode).toBe(401);
    expect((await refresh(token)).statusCode).toBe(200);

    const second = await freshToken();
    const out = await logout(second, owner.accessToken);
    expect(out.statusCode).toBe(204);
    expect((await refresh(second)).statusCode).toBe(401);
  });

  it('logout of an unknown token is a no-op 204', async () => {
    expect((await logout('unknown-token', owner.accessToken)).statusCode).toBe(204);
  });

  it('stores only the SHA-256 hash: no column equals the raw token', async () => {
    const issued = await issueRefreshToken(ctx.db, owner.userId, clock);
    const result = await ctx.pool.query(`select * from refresh_tokens where token_hash = $1`, [sha256Hex(issued.token)]);
    expect(result.rows).toHaveLength(1);
    const row = result.rows[0] as Record<string, unknown>;
    expect(row['token_hash']).toBe(sha256Hex(issued.token));
    for (const value of Object.values(row)) expect(value).not.toBe(issued.token);
    const everything = await ctx.pool.query(`select count(*)::int as n from refresh_tokens where token_hash = $1`, [issued.token]);
    expect(everything.rows[0]?.n).toBe(0);
  });

  it('two simultaneous refreshes of the same token: exactly one succeeds', async () => {
    const token = await freshToken();
    const [a, b] = await Promise.all([refresh(token), refresh(token)]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 401]);
  });
});

describe('POST /v1/auth/refresh rate limit (T-1-20)', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await buildTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('the 31st refresh within a minute from one IP returns 429', async () => {
    const call = () =>
      ctx.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: 'garbage' } });
    for (let i = 1; i <= 30; i++) expect((await call()).statusCode, `call ${i}`).toBe(401);
    const limited = await call();
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: 'rate_limited' });
  });
});

describe('refresh tokens never reach the logs (T-1-16)', () => {
  const lines: string[] = [];
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await buildTestApp({
      config: testConfig({ logLevel: 'info' }),
      logStream: { write: (line: string) => void lines.push(line) },
    });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('login, refresh and logout leave no raw refresh token in the log output', async () => {
    const owner = await seedAndLogin(ctx.app, ctx.db);
    const login = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: owner.email, password: owner.password },
    });
    const first = LoginResponse.parse(login.json()).refreshToken;
    const rotated = await ctx.app.inject({ method: 'POST', url: '/v1/auth/refresh', payload: { refreshToken: first } });
    const second = RefreshResponse.parse(rotated.json()).refreshToken;
    await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      payload: { refreshToken: second },
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });

    const output = lines.join('\n');
    expect(lines.length).toBeGreaterThan(0);
    for (const token of [owner.refreshToken, first, second]) {
      expect(output).not.toContain(token);
    }
  });
});
