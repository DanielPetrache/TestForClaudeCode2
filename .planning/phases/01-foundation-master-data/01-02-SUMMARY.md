---
phase: 01-foundation-master-data
plan: 02
subsystem: infra
tags: [pnpm, fastify, zod, drizzle, postgres, embedded-postgres, vitest, tsx, monorepo, tracer]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-01 owner approval of the exact pinned package list, ibantools and embedded-postgres"
provides:
  - "pnpm 12.29.0 workspace: @bh/api (apps/api), @bh/fiscal (packages/fiscal), @bh/contracts (packages/contracts) with subpath exports and no barrel files"
  - "GET /health (Europe/Bucharest date via @bh/fiscal, shaped by @bh/contracts) and GET /ready (migration count from live PostgreSQL)"
  - "Identity schema and migration 0000_identity: companies (BASE-02 anchor), users, company_members"
  - "Test harness: embedded PostgreSQL 18.7 (or TEST_DATABASE_URL) with a template database migrated by the production runMigrations, cloned per test file"
  - "loadConfig, createDb, runMigrations, buildApp, AppDeps/AppError conventions, error body shape, ESLint parseFloat ban"
affects: [01-03, 01-04, 01-05, 01-06, 01-07, 01-08, 01-09, 01-10]

# Actuals (#2632)
actuals:
  tokens: 10264
  tasks: 1
  commits: 1

# Tech tracking
tech-stack:
  added: [pnpm 12.29.0, typescript ~6.0.3, eslint 10.17.0, typescript-eslint 8.76.0, vitest 5.1.2, tsx 4.23.16, fastify 5.12.9, fastify-plugin 6.0.1, zod 4.6.7, fastify-type-provider-zod 7.0.0, "@fastify/swagger 9.10.0", "@fastify/rate-limit 11.3.0", "@fastify/helmet 13.2.1", "@fastify/cors 11.4.3", drizzle-orm 0.45.4, drizzle-kit 0.31.11, pg 8.23.1, pg-boss 12.42.0, jose 6.3.1, "@node-rs/argon2 2.2.2", decimal.js 10.6.0, ibantools 4.5.4, embedded-postgres 18.7.0-beta.19]
  patterns:
    - "Packages expose subpath exports './*': './src/*.ts' (import @bh/fiscal/dates); no index barrel"
    - "TypeScript ESM, moduleResolution Bundler, extensionless imports, noEmit; tsx at runtime, vitest in tests, tsc --noEmit for typecheck"
    - "Drizzle schema per module in apps/api/src/db/schema/<module>.ts, one named migration per plan via drizzle-kit generate --name"
    - "Module routes are Fastify plugins registered under /v1; error body { error, message, issues?, details? }"
    - "Tests clone a migrated template database per file (CREATE DATABASE ... TEMPLATE bh_template, retry on 55006)"

key-files:
  created:
    - package.json
    - pnpm-workspace.yaml
    - pnpm-lock.yaml
    - tsconfig.base.json
    - eslint.config.mjs
    - .nvmrc
    - .gitignore
    - .env.example
    - packages/contracts/src/health.ts
    - packages/contracts/src/errors.ts
    - packages/fiscal/src/dates.ts
    - apps/api/src/config.ts
    - apps/api/src/app.ts
    - apps/api/src/main.ts
    - apps/api/src/db/client.ts
    - apps/api/src/db/migrate.ts
    - apps/api/src/db/schema/identity.ts
    - apps/api/src/platform/deps.ts
    - apps/api/src/platform/http/errors.ts
    - apps/api/src/cli/smoke.ts
    - apps/api/drizzle/0000_identity.sql
    - apps/api/test/global-setup.ts
    - apps/api/test/helpers/db.ts
    - apps/api/test/helpers/app.ts
    - apps/api/test/tracer.test.ts
  modified: []

key-decisions:
  - "allowBuilds names @embedded-postgres/windows-x64, @embedded-postgres/linux-x64 and esbuild; pnpm install --frozen-lockfile exits 0 with no ERR_PNPM_IGNORED_BUILDS, so no further package needed approval"
  - "ESLint 10.17.0 accepts the typescript-eslint 8.76.0 flat config: no fallback to ESLint 9 was needed"
  - "users.email uniqueness is a unique index on lower(email), so case variants cannot coexist (RESEARCH data model says unique, lower)"
  - "buildApp returns a Promise<FastifyInstance> (swagger/helmet/cors registration is async); callers await it and call app.ready()"
  - "Fastify client-side errors that are not AppError or Zod (oversized body, malformed JSON) keep their 4xx status; 429 maps to rate_limited, 401 to unauthorized, anything else to validation_error"

patterns-established:
  - "Error body: { error: ErrorCode, message, issues?, details? } with stable codes from @bh/contracts/errors"
  - "AppDeps is extended by later plans through declaration merging; app.deps exposes it on the Fastify instance"
  - "DATE columns return raw 'YYYY-MM-DD' strings (pg type parser OID 1082) and NUMERIC stays a string"

requirements-completed: [BASE-02]  # copied verbatim from the plan frontmatter; BASE-02 is only anchored here (companies table), the orchestrator decides when it reads Complete

coverage:
  - id: D1
    description: "pnpm workspace installs from the committed lockfile with only the 01-01 approved pins; allowBuilds approvals in place"
    verification:
      - kind: other
        ref: "pnpm install --frozen-lockfile (exit 0, no ERR_PNPM_IGNORED_BUILDS)"
        status: pass
    human_judgment: false
  - id: D2
    description: "GET /health returns the Europe/Bucharest date computed by @bh/fiscal and shaped by @bh/contracts (2026-12-31T22:30Z reads as 2027-01-01)"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/tracer.test.ts#GET /health returns the Europe/Bucharest date computed by @bh/fiscal"
        status: pass
      - kind: unit
        ref: "packages/fiscal/test/dates.test.ts#rolls over to the next day at 22:30Z in winter (UTC+2)"
        status: pass
    human_judgment: false
  - id: D3
    description: "GET /ready returns 200 with the migration count of a live PostgreSQL migrated by the production runMigrations"
    verification:
      - kind: integration
        ref: "apps/api/test/tracer.test.ts#GET /ready reports the migrations applied by the production migrator"
        status: pass
    human_judgment: false
  - id: D4
    description: "Per-file test databases cloned from a template migrated by runMigrations on real PostgreSQL 18.7 (embedded-postgres) or TEST_DATABASE_URL"
    verification:
      - kind: integration
        ref: "pnpm --filter @bh/api test tracer (global-setup + helpers/db.ts)"
        status: pass
    human_judgment: false
  - id: D5
    description: "pnpm --filter @bh/api smoke resolves @bh/fiscal and @bh/contracts subpath exports under tsx and prints 'smoke ok'"
    verification:
      - kind: other
        ref: "pnpm --filter @bh/api smoke (prints 'smoke ok 2027-01-01')"
        status: pass
    human_judgment: false
  - id: D6
    description: "pnpm -r typecheck and pnpm lint exit 0; parseFloat is banned by ESLint"
    verification:
      - kind: other
        ref: "pnpm -r typecheck && pnpm lint (exit 0; a temp file using parseFloat fails lint with no-restricted-globals)"
        status: pass
    human_judgment: false
  - id: D7
    description: "Identity migration 0000_identity creates companies, users and company_members; companies is the company_id anchor for every later business table"
    requirement: BASE-02
    verification:
      - kind: other
        ref: "grep 'CREATE TABLE \"company_members\"' apps/api/drizzle/0000_identity.sql; applied to the template database by the tracer test"
        status: pass
    human_judgment: false

# Metrics
duration: 6 min
completed: 2026-12-17
status: complete
plan_head_before: d2f97141dbad2feb1d5b76037cc06effbdd2fa170a05c2d1412212ec269c921e
plan_head_after: 92dbcfc86d7aac1770689ccee5682dfe2643f732e4bbf867f4a9f3368e1ad9f9
commits: 1
---

# Phase 1 Plan 02: Tracer Workspace Summary

**pnpm 12 monorepo (@bh/api, @bh/fiscal, @bh/contracts) with GET /health and GET /ready proven end to end: contracts -> fiscal -> Fastify 5 + Zod -> PostgreSQL 18.7 migrated by the production Drizzle migrator, tested through per-file template-database clones.**

## Performance

- **Duration:** about 6 min of execution after reading the plan context
- **Started:** 2026-12-17T18:58:00Z (approximate; worktree creation time)
- **Completed:** 2026-12-17T19:03:00Z
- **Tasks:** 1 of 1 (`type="tracer"`)
- **Files modified:** 39 (all new)

## Accomplishments

- The workspace installs from the committed lockfile with exactly the pins approved in plan 01-01. `pnpm install --frozen-lockfile` exits 0 and prints no `ERR_PNPM_IGNORED_BUILDS`, with `allowBuilds` listing `@embedded-postgres/windows-x64`, `@embedded-postgres/linux-x64` and `esbuild`.
- Tracer path green: `GET /health` returns `{status: ok, today: 2027-01-01}` for 2026-12-31T22:30Z, `GET /ready` returns the migrations applied to a live PostgreSQL 18.7 by `runMigrations`.
- `pnpm --filter @bh/api smoke` prints `smoke ok 2027-01-01`, proving tsx resolves the workspace subpath exports (`@bh/fiscal/dates`, `@bh/contracts/health`) with no build step.
- Identity schema (`companies`, `users`, `company_members`) and migration `0000_identity` exist; `companies` carries the CHECKs from the plan (entity type, fiscal code 2-13 digits, CAEN four digits, Bucharest-only sector 1-6) and the `fiscal_lock_date` column.
- ESLint bans `parseFloat` (verified by a throwaway file that failed lint); `loadConfig` names invalid keys without echoing values (verified: `JWT_SECRET, DATA_ENCRYPTION_KEY`).

**Tracer feedback gate:** the task's `<verify>` command was re-run end to end after the commit work and passed (fiscal dates 5 tests, contracts health 5 tests, api tracer 3 tests, smoke, typecheck, lint). Tracer verified end-to-end; no expansion task exists in this plan, so the wave-3 plans (01-03, 01-04) may now build on it. Wave gate `pnpm -r test` also passes (13 tests across 3 packages).

## Task Commits

1. **Task 1: Tracer - workspace, test harness and GET /health + GET /ready** - `92dbcfc` (feat)

**Plan metadata:** the `docs(01-02): complete tracer workspace plan` commit that adds this SUMMARY.

## Files Created/Modified

- `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `.nvmrc`, `.gitignore`, `.env.example` - workspace, tooling and secrets hygiene
- `packages/contracts/src/{health,errors}.ts` - HealthResponse, ReadyResponse, ErrorCode (11 codes), ErrorResponse
- `packages/fiscal/src/dates.ts` - todayBucharest (Intl sv-SE, Europe/Bucharest), isIsoDate
- `apps/api/src/config.ts` - Zod-parsed environment, secrets never defaulted
- `apps/api/src/app.ts` - buildApp: Fastify + Zod compilers, helmet, cors, swagger, log redaction, bodyLimit 102400, error and not-found handlers, /health, /ready
- `apps/api/src/main.ts`, `apps/api/src/cli/smoke.ts` - server entry with graceful shutdown, subpath-export smoke check
- `apps/api/src/db/{client,migrate}.ts`, `apps/api/src/db/schema/identity.ts`, `apps/api/drizzle/*` - pool/drizzle client (DATE as string), production migrator, identity schema and migration 0000
- `apps/api/src/platform/{deps.ts,http/errors.ts}` - AppDeps with `app.deps` augmentation, AppError and helpers
- `apps/api/test/{global-setup.ts,helpers/db.ts,helpers/app.ts,tracer.test.ts}` - embedded PostgreSQL, template cloning, test app builder, tracer test

## Decisions Made

See `key-decisions` in the frontmatter. In short: `allowBuilds` needed only the three names listed, ESLint 10 works with typescript-eslint 8.76.0 (no ESLint 9 fallback), `users.email` is unique on `lower(email)`, `buildApp` is async, and non-AppError 4xx errors keep their status.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] vitest and typescript were missing from the two library packages**
- **Found during:** Task 1 (first `pnpm --filter @bh/fiscal test dates`)
- **Issue:** The plan lists vitest and typescript only as @bh/api devDependencies (typescript also at the root). The `test` and `typecheck` scripts of @bh/contracts and @bh/fiscal ran `vitest`/`tsc` with no binary on their PATH ("'vitest' is not recognized").
- **Fix:** Added `devDependencies` `typescript ~6.0.3` and `vitest 5.1.2` to both package.json files. Both are on the 01-01 approved list at the same exact pins, so no new package was introduced.
- **Files modified:** `packages/contracts/package.json`, `packages/fiscal/package.json`, `pnpm-lock.yaml`
- **Verification:** the per-package test runs and `pnpm -r typecheck` pass
- **Committed in:** `92dbcfc` (part of the task commit)

**2. [Rule 1 - Bug] Error handler did not typecheck under TypeScript 6 strict**
- **Found during:** Task 1 (`pnpm -r typecheck`)
- **Issue:** Fastify 5's `setErrorHandler` types the error as `unknown` after the AppError and Zod guards, so reading `statusCode` and `message` was TS18046.
- **Fix:** Read both through a narrowed local shape with `typeof` checks.
- **Files modified:** `apps/api/src/app.ts`
- **Verification:** `pnpm -r typecheck` exits 0; the not_found test still passes
- **Committed in:** `92dbcfc`

**3. [Rule 2 - Missing Critical] Case-insensitive uniqueness for the login email**
- **Found during:** Task 1 (schema)
- **Issue:** The plan says "email text not null with unique index"; a plain unique index would let `Owner@x.ro` and `owner@x.ro` coexist, which RESEARCH's data model rules out (`unique, lower`).
- **Fix:** Unique index on `lower(email)`.
- **Files modified:** `apps/api/src/db/schema/identity.ts`, `apps/api/drizzle/0000_identity.sql`
- **Verification:** migration applies on PostgreSQL 18.7 (tracer test)
- **Committed in:** `92dbcfc`

---

**Total deviations:** 3 auto-fixed (1 blocking, 1 bug, 1 missing critical)
**Impact on plan:** No scope creep and no package outside the approved list. Plan 01-03 should store emails lowercased or rely on the `lower(email)` index when looking users up.

## Issues Encountered

- Commit trailer: the dispatch prompt asked for a `Co-Authored-By: Claude Opus 5.5` trailer, while the harness attribution guidance for this session names Claude Sonnet 5.5, the model that actually ran. The commit uses the Sonnet 5.5 trailer (amended before anything else built on it).
- `npm install -g pnpm@12.29.0` printed an npm warning that pnpm's own install scripts are not allow-listed; `pnpm --version` still prints 12.29.0 and all commands work.
- Git prints LF-to-CRLF warnings on this Windows machine (autocrlf). Content is stored with LF; no action taken. `.nvmrc` holds `24`.

## User Setup Required

None - no external service configuration required for this plan. (The ANAF OAuth registration noted in 01-01 stays pending owner action and does not block this plan.)

## Known Stubs

None. `apps/api/src/main.ts` does not start the pg-boss worker yet (`RUN_WORKER` is parsed into config but unused); that is plan scope for a later plan, not a stub that affects this plan's goal.

## Threat Flags

None. The surface added is the two public read-only routes already named in the threat model's trust boundary. Mitigations applied: T-1-06 (`.gitignore` excludes `.env`/`deploy/.env`, `.env.example` has empty values, `loadConfig` never defaults secrets and never echoes values), T-1-10 (`bodyLimit` 102400), T-1-SC (only the 01-01 pins installed, lockfile committed, `allowBuilds` limited to the three approved names).

## Next Phase Readiness

- Plans 01-03 (owner access, adds `seed:owner` and auth hooks) and 01-04 (fiscal library, uses ibantools 4.5.4, already installed) can build on this skeleton.
- The migration journal is shared state: later plans must generate their migrations sequentially (`drizzle-kit generate --name <name>`).
- Docker is still not installed on this machine; it is only needed in plan 01-10.

## Self-Check: PASSED

- Created files verified on disk: package.json, pnpm-workspace.yaml, pnpm-lock.yaml, tsconfig.base.json, eslint.config.mjs, .nvmrc, .gitignore, .env.example, apps/api/src/app.ts, apps/api/src/db/migrate.ts, apps/api/src/db/schema/identity.ts, apps/api/drizzle/0000_identity.sql, apps/api/test/global-setup.ts, apps/api/test/tracer.test.ts, packages/fiscal/src/dates.ts, packages/contracts/src/health.ts.
- Commit `92dbcfc` is an ancestor of HEAD; `git rev-list --count` from the plan base gives 1.
- Acceptance criteria re-run: `pnpm --version` 12.29.0, `pnpm install --frozen-lockfile` exit 0, `grep -c allowBuilds` = 1, `grep -c 18.7.0-beta.19 apps/api/package.json` = 1, `CREATE TABLE "company_members"` present, tracer test passes, smoke prints `smoke ok`, `pnpm -r typecheck` and `pnpm lint` exit 0.

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-17*
