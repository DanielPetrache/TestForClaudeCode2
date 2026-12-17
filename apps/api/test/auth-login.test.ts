import { LoginResponse, MeResponse } from '@bh/contracts/auth';
import { decodeJwt, decodeProtectedHeader, SignJWT } from 'jose';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signAccessToken } from '../src/platform/auth/jwt';
import { buildTestApp, type TestApp } from './helpers/app';
import { createSecondTenant, seedAndLogin, type SeededOwner } from './helpers/auth';

describe('owner login and /v1/me (D-10)', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const login = (email: string, password: string) =>
    ctx.app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email, password } });
  const me = (token?: string) =>
    ctx.app.inject({
      method: 'GET',
      url: '/v1/me',
      ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
    });
  const b64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

  it('right credentials return 200 with an HS256 token that expires 900 seconds after issue', async () => {
    const res = await login(owner.email.toUpperCase(), owner.password);
    expect(res.statusCode).toBe(200);
    const body = LoginResponse.parse(res.json());
    expect(body.user).toEqual({ id: owner.userId, email: owner.email });
    expect(body.companyId).toBe(owner.companyId);
    expect(decodeProtectedHeader(body.accessToken).alg).toBe('HS256');
    const claims = decodeJwt(body.accessToken);
    expect(claims.exp).toBeDefined();
    expect(claims.iat).toBeDefined();
    expect((claims.exp as number) - (claims.iat as number)).toBe(900);
    expect(claims.sub).toBe(owner.userId);
    expect(claims['cid']).toBe(owner.companyId);
    expect(new Date(body.accessTokenExpiresAt).getTime()).toBe((claims.exp as number) * 1000);
  });

  it('wrong password and unknown email return the byte-identical 401 invalid_credentials body', async () => {
    const wrongPassword = await login(owner.email, 'definitely not the password');
    const unknownEmail = await login('nobody@example.test', 'definitely not the password');
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownEmail.statusCode).toBe(401);
    expect(wrongPassword.json()).toMatchObject({ error: 'invalid_credentials' });
    expect(wrongPassword.body).toBe(unknownEmail.body);
  });

  it('rejects unknown body keys (mass assignment) with 400', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email: owner.email, password: owner.password, role: 'admin' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation_error' });
  });

  it('GET /v1/me with the token returns the user, company and owner role', async () => {
    const res = await me(owner.accessToken);
    expect(res.statusCode).toBe(200);
    expect(MeResponse.parse(res.json())).toEqual({
      user: { id: owner.userId, email: owner.email },
      companyId: owner.companyId,
      role: 'owner',
    });
  });

  it('GET /v1/me without a token returns 401 unauthorized', async () => {
    const res = await me();
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ error: 'unauthorized' });
  });

  it('rejects a token signed with another secret', async () => {
    const config = ctx.app.deps.config;
    const forged = await new SignJWT({ cid: owner.companyId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(owner.userId)
      .setIssuer(config.jwtIssuer)
      .setAudience(config.jwtAudience)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('another-secret-another-secret-another-secret-123456'));
    expect((await me(forged)).statusCode).toBe(401);
  });

  it('rejects a token with alg none', async () => {
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
      sub: owner.userId,
      cid: owner.companyId,
      iss: ctx.app.deps.config.jwtIssuer,
      aud: ctx.app.deps.config.jwtAudience,
      iat: now,
      exp: now + 900,
    })}.`;
    expect((await me(unsigned)).statusCode).toBe(401);
  });

  it('rejects an expired token', async () => {
    const issuedLongAgo = new Date(Date.now() - 20 * 60 * 1000);
    const { token } = await signAccessToken({ sub: owner.userId, cid: owner.companyId }, ctx.app.deps.config, issuedLongAgo);
    expect((await me(token)).statusCode).toBe(401);
  });

  it('rejects a validly signed token for a user that does not exist', async () => {
    const { token } = await signAccessToken(
      { sub: '00000000-0000-4000-8000-000000000000', cid: owner.companyId },
      ctx.app.deps.config,
      new Date(),
    );
    expect((await me(token)).statusCode).toBe(401);
  });

  it('rejects a validly signed token once the user is deactivated', async () => {
    const second = await createSecondTenant(ctx.db, ctx.app.deps.config);
    expect((await me(second.accessToken)).statusCode).toBe(200);
    await ctx.db.execute(sql`update users set is_active = false where id = ${second.userId}`);
    expect((await me(second.accessToken)).statusCode).toBe(401);
  });

  it('rejects a token whose company does not match the membership', async () => {
    const { token } = await signAccessToken(
      { sub: owner.userId, cid: '00000000-0000-4000-8000-000000000001' },
      ctx.app.deps.config,
      new Date(),
    );
    expect((await me(token)).statusCode).toBe(401);
  });

  it('the sixth login within one minute for the same IP and email returns 429', async () => {
    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await login('Throttle@Example.test', `wrong-password-${attempt}`);
      expect(res.statusCode, `attempt ${attempt}`).toBe(401);
    }
    const sixth = await login('throttle@example.test', 'wrong-password-6');
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json()).toMatchObject({ error: 'rate_limited' });
  });

  it('the limit is per email: another account is not throttled by it', async () => {
    const res = await login(owner.email, owner.password);
    expect(res.statusCode).toBe(200);
  });
});
