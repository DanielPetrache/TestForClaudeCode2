import { buildApp } from './app';
import { loadConfig } from './config';
import { createDb } from './db/client';
import type { AppDeps } from './platform/deps';
import { createJobRunner } from './platform/jobs/runner';

async function main(): Promise<void> {
  const config = loadConfig();
  const { pool, db } = createDb(config.databaseUrl);
  const deps: AppDeps = { config, db, pool, now: () => new Date() };
  const app = await buildApp(deps);

  // The API process is also the worker when RUN_WORKER=true (D-11: api + postgres + Caddy).
  const jobs = createJobRunner({
    connectionString: config.databaseUrl,
    db,
    runWorker: config.runWorker,
    log: app.log,
  });
  await jobs.start();
  deps.jobs = jobs;

  let closing = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    try {
      await app.close();
      await pool.end();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, 'error during shutdown');
      process.exit(1);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({ host: config.host, port: config.port });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
