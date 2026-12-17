import { HealthResponse, ReadyResponse } from '@bh/contracts/health';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, type TestApp } from './helpers/app';

describe('tracer: contracts -> fiscal -> Fastify -> migrated PostgreSQL', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await buildTestApp({ now: () => new Date('2026-12-31T22:30:00Z') });
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('GET /health returns the Europe/Bucharest date computed by @bh/fiscal', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    const body = HealthResponse.parse(res.json());
    expect(body).toEqual({ status: 'ok', today: '2027-01-01' });
  });

  it('GET /ready reports the migrations applied by the production migrator', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/ready' });
    expect(res.statusCode).toBe(200);
    const body = ReadyResponse.parse(res.json());
    expect(body.migrations).toBeGreaterThanOrEqual(1);
  });

  it('unknown routes return the not_found error body', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'not_found' });
  });
});
