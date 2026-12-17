import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTestApp, testConfig, type TestApp } from './helpers/app';
import { seedAndLogin } from './helpers/auth';

describe('log redaction (T-1-07)', () => {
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

  it('a login and an authenticated /v1/me leave neither the password nor the access token in the logs', async () => {
    const owner = await seedAndLogin(ctx.app, ctx.db);
    const res = await ctx.app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(res.statusCode).toBe(200);

    // Direct probe: values under the configured redact paths must be masked, not written.
    ctx.app.log.info(
      { req: { headers: { authorization: `Bearer ${owner.accessToken}` } }, body: { password: owner.password }, session: { accessToken: owner.accessToken } },
      'redaction probe',
    );

    const output = lines.join('\n');
    expect(lines.length).toBeGreaterThan(0);
    expect(output).toContain('redaction probe');
    expect(output).toContain('[Redacted]');
    expect(output).not.toContain(owner.password);
    expect(output).not.toContain(owner.accessToken);
  });
});
