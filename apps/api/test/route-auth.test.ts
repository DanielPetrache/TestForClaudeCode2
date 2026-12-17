import type { HTTPMethods } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';
import { seedAndLogin, type SeededOwner } from './helpers/auth';

/** The only routes reachable without a token (BASE-02: owner-only API). */
const PUBLIC_ROUTES = new Set(['GET /health', 'GET /ready', 'POST /v1/auth/login', 'POST /v1/auth/refresh']);
const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

describe('owner-only API: route-auth coverage', () => {
  let ctx: TestApp;
  let owner: SeededOwner;

  beforeAll(async () => {
    ctx = await buildTestApp();
    owner = await seedAndLogin(ctx.app, ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const concreteRoutes = () =>
    ctx.app.registeredRoutes.filter((r) => r.method !== 'HEAD' && r.method !== 'OPTIONS');
  const protectedRoutes = () => concreteRoutes().filter((r) => !PUBLIC_ROUTES.has(`${r.method} ${r.url}`));

  it('every registered route outside the public allow-list returns 401 without a token', async () => {
    const protectedList = protectedRoutes();
    // Never pass vacuously: the hook must have collected the protected routes.
    expect(protectedList.length).toBeGreaterThanOrEqual(2);
    for (const r of protectedList) {
      const res = await ctx.app.inject({
        method: r.method as HTTPMethods,
        url: r.url.replace(/:\w+/g, ZERO_UUID),
      });
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(401);
    }
  });

  it('the public allow-list entries really are registered (the filter is not hiding them)', () => {
    const registered = new Set(concreteRoutes().map((r) => `${r.method} ${r.url}`));
    expect(registered.has('GET /health')).toBe(true);
    expect(registered.has('GET /ready')).toBe(true);
    expect(registered.has('POST /v1/auth/login')).toBe(true);
    expect(registered.has('GET /v1/me')).toBe(true);
  });

  it('no signup or registration route exists (D-09)', () => {
    for (const r of ctx.app.registeredRoutes) {
      expect(r.url.toLowerCase(), `${r.method} ${r.url}`).not.toMatch(/register|signup/);
    }
  });

  it('GET /v1/openapi.json is owner-only and documents /v1/me', async () => {
    const anonymous = await ctx.app.inject({ method: 'GET', url: '/v1/openapi.json' });
    expect(anonymous.statusCode).toBe(401);

    const authed = await ctx.app.inject({
      method: 'GET',
      url: '/v1/openapi.json',
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(authed.statusCode).toBe(200);
    const doc = authed.json() as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toContain('/v1/me');
  });
});
