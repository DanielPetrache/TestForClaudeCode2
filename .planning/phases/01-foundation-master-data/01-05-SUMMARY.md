---
phase: 01-foundation-master-data
plan: 05
subsystem: platform
tags: [audit, postgres-triggers, refresh-tokens, jose, pg-boss, outbox, drizzle, fastify, vitest]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-02 buildApp/AppDeps/Db/DbTx/test harness; 01-03 authPlugin, signAccessToken, seedOwner, seedAndLogin, public/protected identity routes"
provides:
  - "audit_events table with database triggers that reject UPDATE, DELETE and TRUNCATE ('audit_events is append-only')"
  - "recordAudit(tx, actor, event, requestId?) writing in the caller's transaction, rejecting secret keys at any depth; pickFields allow-list helper"
  - "refresh_tokens table (SHA-256 hash only) and issueRefreshToken / rotateRefreshToken / revokeRefreshFamily with reuse detection (D-10)"
  - "POST /v1/auth/refresh (public, 30/min per IP), POST /v1/auth/logout (protected), login now returns refreshToken and refreshTokenExpiresAt"
  - "pg-boss job runner: transactional enqueue(boss, tx, queue, data), system.ping worker, maintenance.purge-refresh-tokens cron at 15 3 * * * Europe/Bucharest"
  - "AppDeps.jobs; the app onClose hook stops the runner; main.ts starts it before listen"
  - "ADR 0004 transactional outbox; migrations 0001-0003"
affects: [01-06, 01-07, 01-08, 01-09, 01-10, 03-mobile-auth]

# Actuals (#2632)
actuals:
  tokens: 21000
  tasks: 3
  commits: 6

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Every mutation calls recordAudit(tx, ...) inside its own transaction; payloads are built with pickFields allow-lists"
    - "Side-effect jobs are enqueued only through enqueue(boss, tx, ...), never boss.send outside the business transaction"
    - "Token-like secrets are stored as SHA-256 hex only and compared by hash lookup under SELECT ... FOR UPDATE"
    - "app.deps.jobs is read lazily at close time because main.ts creates the runner after the app (it logs through app.log)"

key-files:
  created:
    - apps/api/src/db/schema/audit.ts
    - apps/api/drizzle/0001_audit_events.sql
    - apps/api/drizzle/0002_audit_immutable.sql
    - apps/api/drizzle/0003_refresh_tokens.sql
    - apps/api/drizzle/meta/0001_snapshot.json
    - apps/api/drizzle/meta/0002_snapshot.json
    - apps/api/drizzle/meta/0003_snapshot.json
    - apps/api/src/platform/audit/record.ts
    - apps/api/src/platform/auth/refresh-tokens.ts
    - apps/api/src/platform/jobs/queues.ts
    - apps/api/src/platform/jobs/runner.ts
    - apps/api/src/platform/jobs/purge-refresh-tokens.ts
    - apps/api/test/audit.test.ts
    - apps/api/test/auth-refresh.test.ts
    - apps/api/test/jobs.test.ts
    - docs/adr/0004-transactional-outbox.md
  modified:
    - apps/api/src/db/schema/identity.ts
    - apps/api/drizzle/meta/_journal.json
    - apps/api/src/cli/seed-owner.ts
    - apps/api/src/modules/identity/routes.ts
    - apps/api/src/platform/deps.ts
    - apps/api/src/app.ts
    - apps/api/src/main.ts
    - packages/contracts/src/auth.ts
    - apps/api/test/helpers/auth.ts

key-decisions:
  - "No grace window on refresh reuse (RESEARCH A14): a second presentation of a rotated token revokes the family. Phase 3 must single-flight refresh calls on the phone"
  - "Two simultaneous refreshes of one token: the row lock serialises them; the loser sees rotated_at, so it is treated as reuse (401) and the family, including the winner's new token, is revoked and audited"
  - "Check order in rotateRefreshToken: missing, revoked, expired all reject silently; only a still-valid but already-rotated token triggers family revocation and the audit event"
  - "Rotation also requires the user to be active; a deactivated owner cannot refresh"
  - "The cron is scheduled only when runWorker is true, together with the workers"
  - "app.ts registers the onClose hook unconditionally and reads deps.jobs at close time, instead of conditionally at build time"

patterns-established:
  - "Audit row and business row commit or roll back together; the DB, not the app, forbids rewriting audit history"
  - "Guard tests already in place (schema-invariants, route-auth, log-redaction) cover refresh_tokens, audit_events and the new routes with no edits"

requirements-completed: [BASE-02, BASE-03, BASE-04, BASE-05]  # copied verbatim from the plan frontmatter; the orchestrator decides when each reads Complete

coverage:
  - id: D1
    description: "recordAudit commits with the business transaction and rolls back with it; row carries company, actor, action, entity, request id and payload"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/audit.test.ts#recordAudit in a committed transaction leaves exactly one row with every column filled"
        status: pass
      - kind: integration
        ref: "apps/api/test/audit.test.ts#recordAudit in a transaction that throws afterwards leaves no row"
        status: pass
    human_judgment: false
  - id: D2
    description: "UPDATE, DELETE and TRUNCATE on audit_events fail at the database with 'audit_events is append-only'"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/audit.test.ts (UPDATE, DELETE, TRUNCATE tests)"
        status: pass
    human_judgment: false
  - id: D3
    description: "recordAudit refuses password, token, refreshToken, tokenHash, passwordHash, cnp (case-insensitive) at any depth, including inside arrays, and writes nothing"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/audit.test.ts#refuses a forbidden key nested at any depth and writes nothing"
        status: pass
      - kind: integration
        ref: "apps/api/test/audit.test.ts#rejects the key %s inside an array element"
        status: pass
    human_judgment: false
  - id: D4
    description: "The owner seed writes an owner.seeded audit event with payload {email} in the seed transaction"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/audit.test.ts#seedOwner wrote one owner.seeded event with payload {email} in the seed transaction"
        status: pass
    human_judgment: false
  - id: D5
    description: "Login returns a refresh token valid 30 days; refresh rotates it and rejects the previous one; reuse revokes the family and audits auth.refresh_reuse_detected"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#rotates: R1 gives a new access token and R2; R1 is rejected afterwards"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#reuse of a rotated token revokes the whole family and writes auth.refresh_reuse_detected"
        status: pass
    human_judgment: false
  - id: D6
    description: "30-day expiry boundary (valid at +30d - 1s, rejected at +30d + 1s), unknown token 401, logout revokes and requires an access token, concurrent refresh yields exactly one 200"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#honours the 30-day expiry boundary"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#logout revokes the refresh token; without an access token it is 401"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#two simultaneous refreshes of the same token: exactly one succeeds"
        status: pass
    human_judgment: false
  - id: D7
    description: "Only the SHA-256 hash is stored and the raw refresh token never appears in logs; the 31st refresh in a minute returns 429"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#stores only the SHA-256 hash: no column equals the raw token"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#login, refresh and logout leave no raw refresh token in the log output"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-refresh.test.ts#the 31st refresh within a minute from one IP returns 429"
        status: pass
    human_judgment: false
  - id: D8
    description: "A job enqueued with enqueue(tx, ...) exists only if the transaction commits; system.ping completes; purge cron is scheduled daily in Europe/Bucharest; restart works"
    requirement: BASE-05
    verification:
      - kind: integration
        ref: "apps/api/test/jobs.test.ts (rollback leaves no job, commit leaves one and the worker completes it, schedule, restart)"
        status: pass
    human_judgment: false
  - id: D9
    description: "purgeRefreshTokens deletes rows expired or revoked more than 1 day ago, keeps the rest, returns the count"
    requirement: BASE-05
    verification:
      - kind: integration
        ref: "apps/api/test/jobs.test.ts#deletes rows expired or revoked more than 1 day before now and keeps the rest"
        status: pass
    human_judgment: false
  - id: D10
    description: "A real server process (pnpm start) starts the pg-boss runner before listen and shuts it down on SIGTERM against a running database"
    verification: []
    human_judgment: true
    rationale: "main.ts wiring was verified by typecheck and by the app-close test with a fake runner; the process was not launched against a live database in this session (no database server outside the test harness)"

# Metrics
duration: 11 min
completed: 2026-12-17
status: complete
plan_head_before: 98219be4a1d9935403a49cf3e1c9d9d2006ee44a52b615b4b16650fcb65b4d5b
plan_head_after: 222b16179c3f134d37da15d7a8bb46663587630149012ace9bc2b38f8090fae4
commits: 6
---

# Phase 1 Plan 05: Audit, Refresh Tokens and Job Outbox Summary

**Database-enforced append-only audit trail written in the caller's transaction, 30-day rotating refresh tokens with family revocation on reuse, and a pg-boss transactional outbox (fromDrizzle) with the system.ping worker and a Bucharest-time refresh-token purge cron.**

## Performance

- **Duration:** about 11 min
- **Started:** 2026-12-17T19:18:00Z (approximate)
- **Completed:** 2026-12-17T19:30:00Z
- **Tasks:** 3 of 3 (all `tdd="true"`)
- **Files modified:** 25 (16 created, 9 modified)

## Accomplishments

- `audit_events` exists with `BEFORE UPDATE OR DELETE` (row) and `BEFORE TRUNCATE` (statement) triggers that raise `audit_events is append-only`. `recordAudit` takes the caller's transaction handle and never opens its own, so the audit row and the business change commit or roll back together. It rejects `password`, `passwordHash`, `token`, `accessToken`, `refreshToken`, `tokenHash`, `cnp` (and snake_case variants, any case, any depth, arrays included) before inserting. `seedOwner` now writes `owner.seeded` in the seed transaction.
- Owner session is complete: login returns a 30-day refresh token; `POST /v1/auth/refresh` rotates it inside one transaction under `SELECT ... FOR UPDATE`; a replayed rotated token revokes the whole family, commits the revocation and the `auth.refresh_reuse_detected` audit row, and then returns 401. `POST /v1/auth/logout` (protected) revokes the family. Only SHA-256 hex is stored.
- `enqueue(boss, tx, queue, data)` uses `fromDrizzle(tx, sql)`: rollback leaves 0 jobs, commit leaves 1. The runner starts pg-boss, creates every queue idempotently, registers the `system.ping` and purge workers and the `15 3 * * *` schedule in `Europe/Bucharest` when `RUN_WORKER` is true. `main.ts` starts it before `listen`; closing the app stops it.

## Task Commits

1. **Task 1: Append-only audit trail**
   - RED `21f1183` (test): audit tests
   - GREEN `ea19e2a` (feat): schema, migrations 0001/0002, recordAudit, seed audit event
2. **Task 2: Refresh-token rotation, logout, rate limit**
   - RED `70fefc9` (test): auth-refresh tests and helper
   - GREEN `8d8da94` (feat): refresh_tokens, migration 0003, refresh-tokens.ts, routes, contracts
3. **Task 3: pg-boss transactional outbox**
   - RED `e2a3d33` (test): jobs tests
   - GREEN `222b161` (feat): queues, runner, purge job, deps/app/main wiring, ADR 0004

**Plan metadata:** the `docs(01-05): complete audit, refresh and jobs plan` commit adding this SUMMARY.

## Files Created/Modified

See `key-files` in the frontmatter. Migrations: `0001_audit_events` (table, FKs, two indexes), `0002_audit_immutable` (custom SQL: function plus two triggers), `0003_refresh_tokens` (table, unique hash, user and family indexes).

## Decisions Made

See `key-decisions` in the frontmatter.

**Requirement for Phase 3 (mobile):** refresh calls MUST be single-flight. There is no grace window, so a retry that presents an already-rotated token (or two concurrent refreshes) revokes the whole session family and logs the owner out. The phone must serialise refresh calls, persist the new refresh token before using it, and on a timeout treat the outcome as unknown only by re-logging in, never by re-sending the old token.

## TDD Gate Compliance

`workflow.tdd_mode` is not enabled in `.planning/config.json`, so `gsd_run check tdd-red-evidence` was not run; the cycle was followed by hand with a `test(01-05)` commit before each `feat(01-05)` commit.

- **Task 1 RED (`21f1183`):** audit.test.ts failed at load (`../src/platform/audit/record` missing). Semantic assessment: a load failure, not an assertion RED; it proves the module did not exist, not that each assertion fails for the planned reason. GREEN (`ea19e2a`): 16 audit tests pass, plus seed-owner and schema-invariants (24 tests in the three files).
- **Task 2 RED (`70fefc9`):** auth-refresh.test.ts failed at load (`refresh-tokens` missing). Same assessment. GREEN (`8d8da94`): 28 tests pass in the `auth` filter (auth-login, auth-refresh, route-auth).
- **Task 3 RED (`e2a3d33`):** jobs.test.ts failed at load (`purge-refresh-tokens` missing). Same assessment. GREEN (`222b161`): 6 tests pass.
- No REFACTOR commit was needed. Wave gate after the last commit: `pnpm -r test` (74 fiscal, 36 contracts, 62 api tests), `pnpm -r typecheck` and `pnpm lint` all exit 0.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] 204 response was not accepted by the Zod type provider**
- **Found during:** Task 2 (`pnpm -r typecheck`)
- **Issue:** with only `response: { 401 }` declared, `reply.code(204).send()` does not typecheck.
- **Fix:** declared `204: z.null()` on `/auth/logout` and send `null`; Fastify still emits an empty 204 body (the test asserts status 204).
- **Files modified:** `apps/api/src/modules/identity/routes.ts`
- **Committed in:** `8d8da94`

**2. [Rule 1 - Bug] Job runner could not be passed to buildApp before it existed**
- **Found during:** Task 3 (wiring `main.ts`)
- **Issue:** the plan passes the runner "in deps", but the runner logs through `app.log`, which exists only after `buildApp`. Registering the onClose hook conditionally at build time would never fire for a runner attached afterwards.
- **Fix:** `buildApp` registers an unconditional onClose hook that calls `deps.jobs?.stop()` (read at close time); `main.ts` builds `deps`, builds the app, creates the runner with `app.log`, starts it, then assigns `deps.jobs`. The app-close test still passes a runner in deps at build time and proves `stop` is called once.
- **Files modified:** `apps/api/src/app.ts`, `apps/api/src/main.ts`
- **Committed in:** `222b161`

**3. [Rule 2 - Missing Critical] Deactivated user can no longer refresh**
- **Found during:** Task 2 (rotation design)
- **Issue:** the plan only named missing/expired/revoked as rejection reasons; a deactivated owner could otherwise keep minting access tokens until the access check rejected each one, and the refresh token stayed alive.
- **Fix:** rotation joins `users.is_active` and rejects when false.
- **Files modified:** `apps/api/src/platform/auth/refresh-tokens.ts`
- **Committed in:** `8d8da94`

---

**Total deviations:** 3 auto-fixed (2 bugs, 1 missing critical)
**Impact on plan:** none on scope; all files are in `files_modified`.

## Issues Encountered

- The Edit tool writes CRLF into files that were LF, so later `node -e` scripts that matched multi-line strings failed on edited files; the remaining edits used the Edit tool. Git prints LF-to-CRLF warnings (autocrlf); stored content is unaffected.
- A throwaway Bash call hung on a stray `cat` (my own typo) and was moved to the background; it modified nothing.
- The plan's `files_modified` lists `apps/api/test/helpers/auth.ts` and contracts only for the refresh additions; the two new `RefreshRequest`/`LogoutRequest` bodies use `strictObject` like `LoginRequest`.

## User Setup Required

None. `RUN_WORKER` already exists in config (default true). No new packages were installed; pg-boss 12.42.0 was the pin approved in 01-01.

## Known Stubs

None in this plan's files. (The six module route stubs from 01-03 remain for 01-06 to 01-09.)

## Threat Flags

None beyond the planned surface: `POST /v1/auth/refresh` (T-1-15, T-1-16, T-1-20 mitigated and tested), `POST /v1/auth/logout` (protected, covered by route-auth), `audit_events` triggers (T-1-17), forbidden-key guard (T-1-18), outbox rollback test (T-1-19). T-1-21 accepted as planned.

## Next Phase Readiness

- Plans 01-06 to 01-09: call `recordAudit(tx, { companyId, userId }, { action, entityType, entityId, payload }, req.id)` inside each mutation transaction with `pickFields` allow-lists, and enqueue side effects with `enqueue(app.deps.jobs.boss, tx, ...)`. `app.deps.jobs` is undefined in tests unless `buildTestApp({ jobs })` is used. The next migration number is 0004; generate it with `drizzle-kit generate --name <name>`.
- The `pgboss` schema is created at runtime by pg-boss and is not in the Drizzle journal; the schema-invariants check only looks at `public`, so it is unaffected.

## Self-Check: PASSED

- Created files verified on disk: audit.ts, record.ts, refresh-tokens.ts, queues.ts, runner.ts, purge-refresh-tokens.ts, the three migrations and snapshots, the three test files, ADR 0004.
- Commits `21f1183`, `ea19e2a`, `70fefc9`, `8d8da94`, `e2a3d33`, `222b161` are ancestors of HEAD; `git rev-list --count` from the plan base `98219be` gives 6.
- Acceptance criteria re-run: `grep -c "audit_events is append-only" 0002_audit_immutable.sql` = 2, `grep -c fromDrizzle runner.ts` = 2, ADR has Context, Decision and Consequences headings, `pnpm -r test`, `pnpm -r typecheck`, `pnpm lint` exit 0.
