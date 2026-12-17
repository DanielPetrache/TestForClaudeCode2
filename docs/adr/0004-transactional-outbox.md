# ADR 0004: Transactional outbox with pg-boss

Status: accepted (Phase 1, plan 01-05)

## Context

Side effects of a business change (PDF rendering, email, e-Factura submission in later phases)
must not fire for work that was rolled back, and must not be lost when the change commits. The
project forbids a Redis dependency (CLAUDE.md: pg-boss on the same Postgres, no Redis, no extra
service to pay for or back up). A single-owner PFA has a low job volume, which Postgres handles
without a separate broker.

## Decision

- Use pg-boss 12 on the same PostgreSQL database. Its tables live in the schema `pgboss`, which
  pg-boss creates and migrates itself on `start()`.
- Enqueue inside the business transaction: `enqueue(boss, tx, queue, data)` calls
  `boss.send(queue, data, { db: fromDrizzle(tx, sql) })`, so the job row is written through the
  caller's Drizzle transaction handle and commits or rolls back with it. A test proves that a
  rolled-back transaction leaves no job and a committed one leaves exactly one.
- Run the worker in the API process, controlled by `RUN_WORKER` (default true). This keeps the
  three-container deployment shape of D-11 (api, postgres, Caddy). The same image can later run
  as a separate worker service.
- Startup order: `boss.start()`, `createQueue` for every queue (idempotent, every start), then
  `boss.work` handlers and `boss.schedule` cron entries. Shutdown: `boss.stop({ graceful: true })`,
  triggered by closing the Fastify app.
- Phase 1 queues: `system.ping` (smoke test of the outbox path) and
  `maintenance.purge-refresh-tokens` (daily at 03:15, timezone `Europe/Bucharest`).

## Consequences

- Jobs are atomic with business rows, so a later phase can enqueue "send invoice email" in the
  same transaction that issues the invoice, with at-least-once delivery. Handlers must be
  idempotent.
- Job state lives in schema `pgboss`; backups of the database include it, and the schema is
  outside the Drizzle migration journal (pg-boss owns its migrations).
- pg-boss opens its own connection pool next to the application pool; size Postgres
  `max_connections` for both.
- Later queues (PDF, email, e-Factura status polling, BNR fetch) are added by their phases by
  extending `QUEUES` and registering a worker in `createJobRunner`.
- The `pgboss` schema uses the same database role as the API by design (single-owner app, no
  external path enqueues jobs); revisit if the product becomes multi-user.
