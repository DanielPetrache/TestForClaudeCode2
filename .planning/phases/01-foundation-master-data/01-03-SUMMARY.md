---
phase: 01-foundation-master-data
plan: 03
subsystem: auth
tags: [fastify, jose, argon2id, rate-limit, jwt, owner-seed, openapi, vitest, postgres]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-02 tracer: buildApp, AppDeps, AppError, identity schema (companies, users, company_members), embedded-PostgreSQL test harness"
provides:
  - "seedOwner() and the seed:owner CLI: one user + company + owner membership, refused when any user exists (D-09)"
  - "POST /v1/auth/login (argon2id, dummyVerify, 5/min per IP+email) and GET /v1/me"
  - "HS256 access JWT, 900 s, algorithm/issuer/audience pinned (D-10); requireCtx and CompanyContext"
  - "authPlugin: onRequest token check plus live membership lookup, applied to the whole protected /v1 scope"
  - "Six empty module route plugins pre-registered in the protected scope (company, fiscal-rules, anaf, clients, catalog, numbering)"
  - "app.registeredRoutes and the owner-only GET /v1/openapi.json"
  - "Permanent guards: route-auth coverage, schema tenancy/no-float invariants, log redaction"
  - "Test helpers seedAndLogin and createSecondTenant"
affects: [01-05, 01-06, 01-07, 01-08, 01-09, 01-10, 03-mobile-auth]

# Actuals (#2632)
actuals:
  tokens: 10959
  tasks: 2
  commits: 4

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Protected scope = one encapsulated /v1 context; authPlugin (fastify-plugin wrapped) is registered first, module plugins after it"
    - "Module routes live in modules/<name>/routes.ts as a default-exported FastifyPluginAsync; app.ts is not edited again to add a module"
    - "Guard tests walk app.registeredRoutes and the live schema, so later plans are covered automatically"
    - "Seed/CLI functions take Db and are tested against a cloned template database"

key-files:
  created:
    - packages/contracts/src/auth.ts
    - apps/api/src/platform/auth/password.ts
    - apps/api/src/platform/auth/jwt.ts
    - apps/api/src/platform/auth/context.ts
    - apps/api/src/platform/auth/plugin.ts
    - apps/api/src/modules/identity/routes.ts
    - apps/api/src/modules/company/routes.ts
    - apps/api/src/modules/fiscal-rules/routes.ts
    - apps/api/src/modules/anaf/routes.ts
    - apps/api/src/modules/clients/routes.ts
    - apps/api/src/modules/catalog/routes.ts
    - apps/api/src/modules/numbering/routes.ts
    - apps/api/src/cli/seed-owner.ts
    - apps/api/test/helpers/auth.ts
    - apps/api/test/auth-login.test.ts
    - apps/api/test/seed-owner.test.ts
    - apps/api/test/route-auth.test.ts
    - apps/api/test/schema-invariants.test.ts
    - apps/api/test/log-redaction.test.ts
  modified:
    - apps/api/src/app.ts
    - apps/api/package.json

key-decisions:
  - "authPlugin is wrapped with fastify-plugin (the plan said not to): registered as a sibling child plugin it would not reach the module routes; the wrapper applies the hook to the protected scope only, which is itself encapsulated from the public routes"
  - "verifyAccessToken takes an optional third argument `now` (defaults to the real clock); the auth plugin passes deps.now() so token issue and verification use the same clock"
  - "Email is normalised with trim().toLowerCase() in seed, login lookup and rate-limit key, matching the unique index on lower(email) from 01-02"
  - "The auth plugin rejects a token whose sub/cid is not a UUID before querying, so a malformed claim can never become a database cast error (500)"
  - "decorateRequest('ctx', null) inside authPlugin and ctx typed as CompanyContext | null | undefined"

patterns-established:
  - "Owner-only by construction: hook on the scope, plus a test that 401s every collected route"
  - "Guard tests prove they can fail (bad_table / double precision column detected; protected-route count >= 2; non-empty log output with a redaction probe)"

requirements-completed: [BASE-02]  # copied verbatim from the plan frontmatter; the orchestrator decides when it reads Complete

coverage:
  - id: D1
    description: "Owner seed creates exactly one user, company and owner membership; a second or concurrent run changes nothing and raises OwnerAlreadyExistsError"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/seed-owner.test.ts#creates exactly one user, one company and one owner membership"
        status: pass
      - kind: integration
        ref: "apps/api/test/seed-owner.test.ts#a second run throws OwnerAlreadyExistsError and changes nothing"
        status: pass
      - kind: integration
        ref: "apps/api/test/seed-owner.test.ts#two concurrent seeds create exactly one owner"
        status: pass
    human_judgment: false
  - id: D2
    description: "Login returns an HS256 access JWT with exp - iat = 900; wrong password and unknown email give byte-identical 401 bodies; the sixth attempt in a minute gets 429"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/auth-login.test.ts#right credentials return 200 with an HS256 token that expires 900 seconds after issue"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-login.test.ts#wrong password and unknown email return the byte-identical 401 invalid_credentials body"
        status: pass
      - kind: integration
        ref: "apps/api/test/auth-login.test.ts#the sixth login within one minute for the same IP and email returns 429"
        status: pass
    human_judgment: false
  - id: D3
    description: "/v1/me resolves the CompanyContext; missing, foreign-secret, alg none, expired, unknown-user, deactivated-user and wrong-company tokens all return 401"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/auth-login.test.ts (GET /v1/me and token rejection cases)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Every registered route outside GET /health, GET /ready, POST /v1/auth/login, POST /v1/auth/refresh returns 401 without a token; no signup/register route; openapi.json is owner-only"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/route-auth.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "Tenancy and no-float invariants hold on the live schema and are proven able to fail"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/schema-invariants.test.ts"
        status: pass
    human_judgment: false
  - id: D6
    description: "Password and access token never appear in API log output; redaction proven by a probe line"
    verification:
      - kind: integration
        ref: "apps/api/test/log-redaction.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "pnpm seed:owner against a real database from the shell (env-driven CLI entry point)"
    verification: []
    human_judgment: true
    rationale: "The CLI main() was exercised only for its missing-env path (exit 2, prints the usage line); the success path is covered through seedOwner() in tests, not through a spawned process against a running server database"

# Metrics
duration: 8 min
completed: 2026-12-17
status: complete
plan_head_before: bc352d8542a6ede1fb3f56104512b1796b74cfb0e4f23a71b14bd07e326fbbc8
plan_head_after: 487241b9c1dd7eb196949843a830b39585b0ef1c2589b6fb04e973067f4b7ea1
commits: 4
---

# Phase 1 Plan 03: Owner-Only Access Summary

**Owner seed CLI, argon2id login with a 15-minute HS256 jose JWT (algorithm, issuer, audience pinned), and a protected `/v1` scope that checks the token and the live membership on every request, guarded by route-auth, schema-tenancy and log-redaction tests.**

## Performance

- **Duration:** about 8 min
- **Started:** 2026-12-17T19:07:00Z (approximate)
- **Completed:** 2026-12-17T19:15:20Z
- **Tasks:** 2 of 2 (both `tdd="true"`)
- **Files modified:** 21 (19 created, 2 modified)

## Accomplishments

- `seedOwner(db, input)` validates input (field names only in errors, never values), then inside one transaction takes `LOCK TABLE users IN EXCLUSIVE MODE`, refuses with `OwnerAlreadyExistsError` if any user exists, and inserts company, user (argon2id) and owner membership. A concurrency test shows two simultaneous seeds produce exactly one owner. No VAT period or other fiscal data is created. `pnpm --filter @bh/api seed:owner` is the only way an account is created; no signup route exists and a test enforces it.
- `POST /v1/auth/login` returns `{accessToken, accessTokenExpiresAt, user, companyId}`; the JWT is HS256 with `exp - iat = 900`. Unknown email runs `dummyVerify` and returns the same 401 `invalid_credentials` bytes as a wrong password. A route-level `@fastify/rate-limit` (5 per minute, `preHandler` hook, key `ip:lower(email)`) returns 429 `rate_limited` on the sixth attempt.
- `authPlugin` verifies the bearer token (HS256 only, issuer and audience pinned, UUID claim check) and then requires an active user with a membership for exactly that `sub`/`cid`; deactivating a user or pointing the token at another company yields 401 immediately.
- Six module route stubs are registered in the protected scope, so plans 01-06 to 01-09 fill their routes without touching `app.ts`. `GET /v1/openapi.json` serves the Swagger document to the owner only.
- Permanent guards: `route-auth` walks `app.registeredRoutes` (at least 2 protected routes, every one 401 without a token), `schema-invariants` checks `company_id NOT NULL` + FK to `companies` outside the allow-list and no `real`/`double precision` columns (and proves it detects a violating table), `log-redaction` captures logs and finds neither password nor token while a probe line shows `[Redacted]`.

## Task Commits

1. **Task 1: Owner seed CLI, login and GET /v1/me (D-09, D-10)**
   - RED `5b370d2` (test): seed-owner and auth-login tests, `helpers/auth.ts`
   - GREEN `a2748c1` (feat): contracts/auth, password, jwt, context, plugin, identity routes, seed CLI, app wiring, `seed:owner` script
2. **Task 2: Owner-only guarantees**
   - RED `0f5847e` (test): route-auth, schema-invariants, log-redaction
   - GREEN `487241b` (feat): `registeredRoutes` onRoute hook, six module stubs, owner-only `openapi.json`

**Plan metadata:** the `docs(01-03): complete owner-only access plan` commit adding this SUMMARY.

## Files Created/Modified

- `packages/contracts/src/auth.ts` - `LoginRequest` (strict), `LoginResponse`, `MeResponse`
- `apps/api/src/platform/auth/{password,jwt,context,plugin}.ts` - argon2id helpers with `dummyVerify`; sign/verify; `CompanyContext` and `requireCtx`; `authPlugin`
- `apps/api/src/modules/identity/routes.ts` - `publicIdentityRoutes` (login) and `protectedIdentityRoutes` (/me)
- `apps/api/src/modules/{company,fiscal-rules,anaf,clients,catalog,numbering}/routes.ts` - empty plugins naming the plan that fills them
- `apps/api/src/cli/seed-owner.ts` - `seedOwner`, `OwnerAlreadyExistsError`, CLI main
- `apps/api/src/app.ts` - rate-limit registration, route registry, public and protected scopes, module registration, openapi route
- `apps/api/package.json` - `seed:owner` script (no dependency changes)
- `apps/api/test/*` - helpers and the five test files above

## Decisions Made

See `key-decisions` in the frontmatter. The important one is the `fastify-plugin` wrapper on `authPlugin` (deviation 1 below).

## TDD Gate Compliance

`workflow.tdd_mode` is not enabled in `.planning/config.json`, so `gsd_run check tdd-red-evidence` was not run; the cycle was followed by hand.

- **Task 1 RED (`5b370d2`):** both test files failed at load: `Cannot find package '@bh/contracts/auth'` and `Cannot find module '../src/cli/seed-owner'`. Semantic assessment: this is a load failure (missing modules), not an assertion RED, because the tests import the new modules statically. It proves nothing ran, not that the assertions fail for the planned reason. Behavior was exercised for the first time at GREEN, where one real defect surfaced (deviation 1), which indicates the tests are able to fail on behavior.
- **Task 1 GREEN (`a2748c1`):** 17 tests pass in auth-login and seed-owner.
- **Task 2 RED (`0f5847e`):** route-auth failed on assertions and a TypeError (`registeredRoutes` undefined, openapi 404 instead of 401). schema-invariants and log-redaction passed already: they are guards over 01-02 code and the plan says to confirm they pass; they assert non-vacuous conditions (>= 3 tables, bad table detected, non-empty log output with `[Redacted]` probe).
- **Task 2 GREEN (`487241b`):** all three pass; full wave gate `pnpm -r test` (29 api tests, 5 + 5 in packages), `pnpm -r typecheck` and `pnpm lint` exit 0.
- No REFACTOR commit was needed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] authPlugin must be wrapped with fastify-plugin to protect sibling module routes**
- **Found during:** Task 1 (`GET /v1/me` returned 401 for a valid token)
- **Issue:** The plan says authPlugin is "a plain encapsulated plugin, NOT wrapped with fastify-plugin". Registered with `scope.register(authPlugin)` that way, its `onRequest` hook stays inside authPlugin's own context and never runs for routes registered as siblings in the protected scope. The route still answered 401 only because the handler's `requireCtx` found no context; any module route that did not call `requireCtx` (every stub, and `/v1/openapi.json`) would have been publicly reachable. Debugging with temporary writes confirmed the hook never fired.
- **Fix:** `authPlugin = fp(authPluginImpl, { name: 'bh-auth' })` (fastify-plugin 6.0.1 is already an approved dependency). The hook now applies to the protected scope and every module registered after it, and does not leak to `/health`, `/ready` or `/v1/auth/login` because the protected scope itself is an encapsulated context. The route-auth test (openapi.json is 401 without a token and does not call `requireCtx`) now guards exactly this.
- **Files modified:** `apps/api/src/platform/auth/plugin.ts`
- **Verification:** auth-login and route-auth pass; both would fail without the wrapper.
- **Committed in:** `a2748c1`

**2. [Rule 2 - Missing Critical] UUID check on token claims before the membership query**
- **Found during:** Task 1 (hardening the plugin)
- **Issue:** `sub`/`cid` were passed straight to a `uuid` column comparison; a validly signed but malformed claim would raise a PostgreSQL cast error and surface as 500.
- **Fix:** `z.uuid()` check on both claims, otherwise `unauthorized()`.
- **Files modified:** `apps/api/src/platform/auth/plugin.ts`
- **Committed in:** `a2748c1`

**3. [Rule 2 - Missing Critical] `verifyAccessToken` accepts an optional `now`**
- **Found during:** Task 1 (clock consistency)
- **Issue:** Tokens are issued with `deps.now()` but verification used the real clock, so an app wired to a fake clock could not verify its own tokens.
- **Fix:** optional third parameter `now?: Date` mapped to jose `currentDate`; the plugin passes `deps.now()`. The planned two-argument call still works.
- **Files modified:** `apps/api/src/platform/auth/jwt.ts`, `apps/api/src/platform/auth/plugin.ts`
- **Committed in:** `a2748c1`

---

**Total deviations:** 3 auto-fixed (1 bug, 2 missing critical)
**Impact on plan:** All three are necessary for the owner-only guarantee; no new package, no file outside `files_modified` (the six stubs and tests are all listed there).

## Issues Encountered

- `app.ts` had mixed CRLF/LF line endings from 01-02, so a scripted replace silently did nothing; fixed with the Edit tool and by normalising the file to LF before the second edit. Git prints LF-to-CRLF warnings (autocrlf), content unaffected.
- No Python on this machine; edits used the Edit tool and `node -e` scripts.

## User Setup Required

None - no external service configuration. To create the owner on a real database run `pnpm --filter @bh/api seed:owner` with `DATABASE_URL`, `OWNER_EMAIL`, `OWNER_PASSWORD` (>= 12 chars) and `OWNER_COMPANY_NAME` set.

## Known Stubs

The six `modules/*/routes.ts` files are intentionally empty plugins (plan scope): company and fiscal-rules are filled by 01-06, anaf by 01-07, clients by 01-08, catalog and numbering by 01-09. `POST /v1/auth/refresh` is on the public allow-list but does not exist yet; refresh-token rotation is not part of this plan's tasks.

## Threat Flags

None. Surface added is the planned login route, `/v1/me`, and the owner-only OpenAPI route; T-1-02, T-1-03, T-1-04, T-1-05, T-1-07, T-1-08, T-1-09 mitigations are in place and tested. T-1-11: `trustProxy` stays false by default; the rate-limit key uses `req.ip`.

## Next Phase Readiness

- Plans 01-06 to 01-09 can fill their `modules/<name>/routes.ts` (default-exported `FastifyPluginAsync`) and call `requireCtx(req)`; new tables and routes are covered automatically by `schema-invariants` and `route-auth`. `createSecondTenant` uses the fixed email `second@example.test`, so call it once per test database.
- The schema-invariants allow-list already names `refresh_tokens`, `vat_rates` and `fiscal_parameters` for the plans that create them.
- `POST /v1/auth/refresh` and the `refresh_tokens` table are not implemented here; Phase 3 (or a later plan) must add them with the single-flight requirement from RESEARCH Pattern 6.

## Self-Check: PASSED

- Created files verified on disk: contracts `auth.ts`, the four `platform/auth/*.ts`, `modules/identity/routes.ts`, the six module stubs, `cli/seed-owner.ts`, `helpers/auth.ts` and the five test files.
- Commits `5b370d2`, `a2748c1`, `0f5847e`, `487241b` are ancestors of HEAD; `git rev-list --count` from the plan base `bc352d8` gives 4.
- Acceptance criteria re-run: `grep -c algorithms jwt.ts` = 1, `grep -c "seed:owner" package.json` = 1, `grep -c registeredRoutes app.ts` = 4, six route files exist, `pnpm -r test`, `pnpm -r typecheck`, `pnpm lint` exit 0.

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-17*
