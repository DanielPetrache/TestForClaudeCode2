---
phase: 01-foundation-master-data
plan: 09
subsystem: catalog-numbering
tags: [services, numbering-series, allocate-number, vat-category, numeric, row-lock, drizzle, fastify, zod, vitest, tdd, migrate-live]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-06 loadVatRates + vatRateOn dated VAT rates, ADR 0001; 01-08 client module pattern (ctx filter, audit, 23505 mapping, archive/restore) and migrations to 0007; 01-05 recordAudit/pickFields; 01-04 roNameKey/normalizeRoText, formatDocumentNumber/nextNumberFromLastIssued, unitPriceString/boundedText; 01-02 createDb/AppError/buildTestApp"
provides:
  - "services table (net unit_price NUMERIC(14,4), vat_category only, unit_code C62/HUR/DAY/MON, name_key with partial unique index on active rows), migration 0008"
  - "GET/POST /v1/services, GET/PATCH /v1/services/:id, POST /v1/services/:id/archive|restore; every response carries vatRateEffective resolved for today (Europe/Bucharest) from vat_rates"
  - "numbering_series table (plain integer counters, no sequence, CHECKs, unique (company_id, prefix)), migration 0009"
  - "GET/POST /v1/series, GET/PATCH /v1/series/:id, GET /v1/series/:id/next, POST /v1/series/:id/archive; seed = last issued + 1, D-07 preview, edit only before the first allocation (409 series_in_use)"
  - "allocateNumber(tx, ctx, seriesId): the row-locked, gap-free allocator Phase 2 calls inside the issue transaction"
  - "@bh/contracts/catalog and @bh/contracts/numbering"
  - "pnpm --filter @bh/api db:migrate-live: applies all migrations to a persistent embedded Postgres 18.7 (or DATABASE_URL) twice and checks applied = journal"
  - "ADR 0002 for the counter-row numbering and the D-07 format"
affects: [01-10, phase-02-invoicing, phase-04-efactura]

# Actuals (#2632)
actuals:
  tokens: 23200
  tasks: 3
  commits: 7

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "A catalog row stores a category, never a rate; the response resolves the rate per request with loadVatRates (once) + vatRateOn(category, todayBucharest(deps.now()))"
    - "Counter-row numbering: UPDATE ... SET next_number = next_number + 1 ... RETURNING on the caller's transaction, so the lock lasts until the issuing transaction ends and a rollback burns nothing"
    - "Concurrency proof by construction: a dedicated createDb(url, { max: 20 }) pool, a 20-party barrier inside open transactions, a pg_stat_activity count and distinct pg_backend_pid values, plus a capped-pool case proving the barrier fails when fewer than 20 can be in flight"
    - "Edit-lock rule enforced twice: FOR UPDATE row lock plus the same guard (next_number = initial_next_number) in the UPDATE's WHERE"
    - "Schema gate: drizzle-kit check/generate (no drift) then migrate-live (applied = journal) then a fresh-database migration test"

key-files:
  created:
    - apps/api/src/db/schema/catalog.ts
    - apps/api/src/db/schema/numbering.ts
    - apps/api/drizzle/0008_services.sql
    - apps/api/drizzle/0009_numbering_series.sql
    - apps/api/drizzle/meta/0008_snapshot.json
    - apps/api/drizzle/meta/0009_snapshot.json
    - apps/api/src/modules/catalog/service.ts
    - apps/api/src/modules/numbering/service.ts
    - apps/api/src/modules/numbering/allocate.ts
    - packages/contracts/src/catalog.ts
    - packages/contracts/src/numbering.ts
    - apps/api/scripts/migrate-live.ts
    - apps/api/test/services.test.ts
    - apps/api/test/series.test.ts
    - apps/api/test/numbering-concurrency.test.ts
    - apps/api/test/migrations.test.ts
    - docs/adr/0002-numbering.md
  modified:
    - apps/api/src/modules/catalog/routes.ts
    - apps/api/src/modules/numbering/routes.ts
    - apps/api/drizzle/meta/_journal.json
    - apps/api/package.json
    - apps/api/tsconfig.json

key-decisions:
  - "A service stores only its VAT category; vatRateEffective is computed per response from the dated vat_rates table (no stored rate, ADR 0001). The services table has no column containing 'rate', checked through information_schema"
  - "Name uniqueness uses an application-computed name_key (roNameKey) with a partial unique index on active rows, so it does not depend on the database locale; restoring an archived service whose name is now taken is 409"
  - "unitPrice is a decimal string end to end (regex, NUMERIC(14,4), pass-through of Postgres' four-decimal form); '10.5' is returned as '10.5000', five decimals and JSON numbers are 400, nothing is rounded"
  - "Unit codes are limited to C62/HUR/DAY/MON (RESEARCH A5) and the currency to RON, both also as DB CHECKs"
  - "The series API takes SmartBill's last issued number and stores last + 1 in both counters; the printed number is prefix + one space + zero-padded number, never truncated (D-06, D-07)"
  - "Prefixes are unique per company across invoice and proforma series and stay reserved after archiving; series are archived, never deleted"
  - "PATCH of a series locks the row FOR UPDATE, refuses when archived (409 conflict, details.reason series_archived) or in use (409 series_in_use), and repeats next_number = initial_next_number in the UPDATE's WHERE"
  - "allocateNumber distinguishes an archived series (409 conflict, details.reason series_archived) from a missing or foreign one (404 not_found) with a follow-up SELECT scoped to the caller's company"

patterns-established:
  - "No route or function writes next_number except allocateNumber; request contracts are strict so nextNumber/initialNextNumber in a body is a 400"
  - "Concurrency tests that claim N-way overlap must prove the overlap (barrier + pg_stat_activity + distinct backend pids) and show the barrier failing on an undersized pool"

requirements-completed: [BASE-04, BASE-05]  # copied verbatim from the plan frontmatter; the orchestrator decides when it reads Complete

coverage:
  - id: D1
    description: "Owner can create, list, read, edit, archive and restore services with a name, exact net unit price, unit code and VAT category; each response shows the VAT rate in force today resolved from the dated vat_rates table (21.00 standard in 2026; reduced 9.00 on 2025-07-31 and 11.00 on 2025-08-01; exempt and zero 0.00)"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/services.test.ts#empty and create"
        status: pass
      - kind: integration
        ref: "apps/api/test/services.test.ts#dated VAT rate (the service stores only the category)"
        status: pass
      - kind: integration
        ref: "apps/api/test/services.test.ts#PATCH, archive and restore"
        status: pass
    human_judgment: false
  - id: D2
    description: "Boundary, empty, encoding and precision edges: prices 0 and 9999999999.9999 accepted, -0.01 / 10000000000 / 10.12345 / 1e3 / '' / JSON number rejected and never rounded; names of 1 and 200 code points accepted, 201 / empty / whitespace rejected; cedilla stored as comma-below and a case or cedilla variant of an active name is 409"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/services.test.ts#boundary, precision and rejections"
        status: pass
      - kind: integration
        ref: "apps/api/test/services.test.ts#name uniqueness (encoding)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Another company's services return 404 on read, edit, archive and restore and never appear in a list; a literal vatRate in a body is a 400 and the table has no rate column"
    requirement: BASE-04
    verification:
      - kind: integration
        ref: "apps/api/test/services.test.ts#another company"
        status: pass
      - kind: integration
        ref: "apps/api/test/services.test.ts#the services table has no column whose name contains \"rate\" and no stored rate"
        status: pass
    human_judgment: false
  - id: D4
    description: "Owner can create invoice and proforma series seeded from SmartBill's last issued number (42 gives 'ABC 0043', 0 gives 'NEW 0001'), with strict validation of type, prefix, pad width and seed, per-company prefix uniqueness, and a read-only next-number preview"
    requirement: BASE-05
    verification:
      - kind: integration
        ref: "apps/api/test/series.test.ts#create and preview (D-05, D-06, D-07)"
        status: pass
      - kind: integration
        ref: "apps/api/test/series.test.ts#rejections"
        status: pass
    human_judgment: false
  - id: D5
    description: "Prefix, pad width and seed are editable until the first allocation, then PATCH is 409 series_in_use and the row is unchanged; no body can set the counter; no sequence, identity or nextval exists on the counters"
    requirement: BASE-05
    verification:
      - kind: integration
        ref: "apps/api/test/series.test.ts#editing is possible until the first allocation (D-06)"
        status: pass
      - kind: integration
        ref: "apps/api/test/series.test.ts#schema"
        status: pass
    human_judgment: false
  - id: D6
    description: "allocateNumber run by 20 transactions that are genuinely open at once on 20 distinct connections yields 43..62 with no duplicate and leaves the counter at 63; a rolled-back allocation burns no number; a second allocation waits for the first transaction's commit; archived and foreign series are refused"
    requirement: BASE-05
    verification:
      - kind: integration
        ref: "apps/api/test/numbering-concurrency.test.ts#20 transactions that are really open at the same time get 43..62 with no gap and no duplicate"
        status: pass
      - kind: integration
        ref: "apps/api/test/numbering-concurrency.test.ts#a rolled-back allocation burns no number: the next committed allocation returns the same one"
        status: pass
      - kind: integration
        ref: "apps/api/test/series.test.ts#allocateNumber (the caller's transaction, no sequence)"
        status: pass
    human_judgment: false
  - id: D7
    description: "Every Phase 1 migration (0000-0009) applies once to an empty database and a second run applies nothing; the live development database reports applied equal to the journal on two consecutive runs; drizzle-kit check and generate report no drift"
    requirement: BASE-05
    verification:
      - kind: integration
        ref: "apps/api/test/migrations.test.ts"
        status: pass
      - kind: other
        ref: "pnpm --filter @bh/api db:migrate-live (applied=10 journal=10, twice, after a server restart)"
        status: pass
    human_judgment: false
  - id: D8
    description: "SmartBill's real series prefix, last issued number and pad width are entered by the owner at setup time, and the DAY/MON unit codes are accepted by CIUS-RO"
    verification: []
    human_judgment: true
    rationale: "Nothing is hard-coded; the real SmartBill values are owner-supplied data (RESEARCH Open Question 3, a go-live blocker in STATE.md) and the unit-code validity is confirmed against CIUS-RO in Phase 4 (RESEARCH A5)"

# Metrics
duration: about 25 min
completed: 2026-12-18
status: complete
plan_head_before: c0dc1d4fd472590ed3fc16e01378d7628b0b2bf896fa3eb9676d68d2b4283438
plan_head_after: 95e246f3f6a2ac8a65479de8024e809e996926c05329caa2c29ca219519a2fcf
commits: 7
---

# Phase 1 Plan 09: Services Catalog and Numbering Series Summary

**A services catalog that stores an exact NUMERIC(14,4) net price and only a VAT category (the dated rate is resolved per response), numbering series seeded from SmartBill's last issued number in the `ABC 0043` format, and `allocateNumber`, a row-locked gap-free allocator proven with 20 genuinely overlapping transactions, plus a live-database migration gate that matches the journal.**

## Performance

- **Duration:** about 25 min of active work
- **Started:** 2026-12-18T11:26:00Z (approximate)
- **Completed:** 2026-12-18T11:52:00Z
- **Tasks:** 3 of 3 (Tasks 1 and 2 `tdd="true"`; Task 3 is the `gate="blocking"` schema-apply task, run as an automated check)
- **Files modified:** 22 (17 created, 5 modified; measured against the plan base)

## Accomplishments

- **Services (BASE-04, T-1-39, T-1-40):** the table holds the net `unit_price` as NUMERIC(14,4) (returned as the string Postgres produces, so `10.5` reads back `10.5000`), a `vat_category` and CHECKs on unit code, currency and price; no column stores a rate. Responses add `vatRateEffective` from `loadVatRates` once per request and `vatRateOn(category, todayBucharest(now))` (21.00 standard in 2026, reduced 9.00 on 2025-07-31 and 11.00 on 2025-08-01, exempt and zero 0.00; a test pins the Bucharest midnight). The price contract rejects negatives, exponents, a fifth decimal, an empty string and a JSON number, and never rounds. Names are normalised (cedilla to comma-below) and keyed with `roNameKey`; a partial unique index on active rows gives 409 for `consultanță it` against an active `Consultanță IT`, allows the name again after archiving, and refuses restoring the duplicate. Every query filters by `ctx.companyId` (second tenant: 404), mutations write audit rows, there is no DELETE.
- **Numbering series (BASE-05, T-1-37):** a series is seeded from SmartBill's last issued number (42 gives `initial_next_number = next_number = 43`, preview `ABC 0043`; 0 gives `NEW 0001`), with a number wider than the pad never truncated. Prefix, width and seed change only while `next_number = initial_next_number`; afterwards PATCH is `409 series_in_use` and the row is unchanged. The request contracts are strict, so a body carrying `nextNumber` or `initialNextNumber` is a 400, and the counter columns have no default, identity or sequence (checked in `information_schema` and `pg_class`). Database CHECKs back the prefix format, pad width and the counter relation; prefixes are unique per company across both document types and stay reserved after archiving.
- **allocateNumber (T-1-38):** one `UPDATE numbering_series SET next_number = next_number + 1 ... RETURNING` on the caller's transaction. The concurrency test opens 20 transactions together on a dedicated `createDb(url, { max: 20 })` pool, each records `pg_backend_pid()` and waits at a 20-party barrier; the 20th arrival counts `pg_stat_activity` rows with an open transaction on the test database. It asserts at least 20 open transactions, 20 distinct pids, the numbers exactly 43..62 and the counter at 63. A second case caps the pool at 3 and expects the barrier to fail with `only k of 20 transactions in flight`, so the test cannot pass with serialised transactions. A rollback leaves the counter untouched, and a second allocation demonstrably waits for the first transaction's commit.
- **Schema gate (Task 3, BLOCKING):** `drizzle-kit check` is clean and `drizzle-kit generate` reports `No schema changes`; `db:migrate-live` started a persistent embedded Postgres 18.7 under `apps/api/.data/dev-pg` and printed `applied=10 journal=10` on three consecutive invocations (the later ones after the server had been stopped and restarted), exit 0. `migrations.test.ts` migrates an empty database (not cloned from the template), applies a second run with nothing new, and checks the 12 tables, the audit immutability triggers, 4 VAT rate rows and 2 fiscal parameter rows.
- **Wave gate:** `pnpm --filter @bh/api db:migrate-live && pnpm -r test && pnpm -r typecheck && pnpm lint` exits 0 (fiscal 74, contracts 36, api 347 passed and 1 skipped; the skipped test is the opt-in `anaf-live`). `route-auth` covers the new routes with no change.

## Task Commits

1. **Task 1: Services catalog** - schema/migration `aa1dc9f` (chore), RED `f805455` (test), GREEN `feb7e72` (feat)
2. **Task 2: Numbering series and allocateNumber** - schema/migration `fea2d8f` (chore), RED `18b2e1d` (test), GREEN `ed71d37` (feat)
3. **Task 3: [BLOCKING] schema apply** - `95e246f` (chore)

**Plan metadata:** the `docs(01-09): complete services catalog and numbering plan` commit adding this SUMMARY.

## Files Created/Modified

See `key-files` in the frontmatter. Migrations: `0008_services`, `0009_numbering_series`; the journal now ends at 0009 and this is the last plan of the phase that changes the schema. `app.ts`, `config.ts`, the shared error handler, the fiscal package and the existing contracts were not touched.

## Decisions Made

See `key-decisions` in the frontmatter.

### Discretion choices

- Services store only a VAT category and resolve the rate in force by date from `vat_rates` (no stored rate, ADR 0001).
- Name uniqueness goes through `name_key` (`roNameKey`) with a partial unique index on active rows, which avoids depending on the database locale for `lower()`.
- Unit codes are limited to C62/HUR/DAY/MON (RESEARCH A5; DAY and MON are confirmed against CIUS-RO in Phase 4); currency is RON only in this phase.
- Series prefixes are unique per company across both document types and stay reserved after archiving, because issued numbers carry them.

## TDD Gate Compliance

`workflow.tdd_mode` is not enabled in `.planning/config.json`, so `gsd_run check tdd-red-evidence` was not run; the cycle was followed by hand, with the table and migration committed first (`aa1dc9f`, `fea2d8f`) so the RED is not a missing-relation fault, as in 01-06 and 01-08.

- **Task 1 RED (`f805455`):** the routes were still the empty plugin. 25 of 27 tests failed on assertions (404 where 200/201/400 were expected); 2 passed: the "no DELETE route" case (404 by construction) and the "no column containing rate" check (the table exists from `aa1dc9f`). Semantic assessment: the target tests executed and failed on the planned status codes, not on an import or fixture fault. **GREEN (`feb7e72`):** all 27 pass.
- **Task 2 RED (`18b2e1d`):** throwing stubs for `allocateNumber` and `createSeries` and empty routes. 37 of 38 tests failed on assertions or on the stub's `not implemented`; 1 passed (the no-nextval schema check, true by construction since `aa1dc9f`). A route-missing and stub RED, not a deeper-behavior RED; the target tests executed and failed for the planned reason. **GREEN (`ed71d37`):** 42 pass across series, numbering-concurrency and route-auth on the first run.
- **Task 3** is not `tdd="true"` (`95e246f`, single commit).
- No REFACTOR commit was needed.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `scripts/` added to `apps/api/tsconfig.json` include**
- **Found during:** Task 3
- **Issue:** `tsc` only included `src`, `test` and `vitest.config.ts`, so the new `scripts/migrate-live.ts` would never be type-checked by `pnpm typecheck`.
- **Fix:** added `"scripts"` to the include list (a file not in `files_modified`).
- **Files modified:** `apps/api/tsconfig.json`
- **Verification:** `pnpm -r typecheck` exits 0 with the script included.
- **Committed in:** `95e246f`

**2. [Rule 2 - Missing Critical] An archived series refuses PATCH, and an empty PATCH is a 400**
- **Found during:** Task 2 design
- **Issue:** the plan does not say what PATCH does to an archived series (a prefix on issued numbers must not change) or to an empty body (a silent no-op that would still return 200 after a series is in use).
- **Fix:** an archived series answers 409 `conflict` with `details.reason 'series_archived'`; `PatchSeriesRequest` requires at least one field. Both are tested.
- **Files modified:** `apps/api/src/modules/numbering/service.ts`, `packages/contracts/src/numbering.ts`
- **Committed in:** `ed71d37`

**3. [Rule 3 - Blocking] `migrate-live` uses `process.exitCode`, and the dev port is overridable**
- **Found during:** Task 3
- **Issue:** `process.exit` inside the script printed embedded-postgres' "SYNCHRONOUS TERMINATION NOTICE" (async exit hooks skipped), and parallel worktrees cannot all bind port 54329.
- **Fix:** the script sets `process.exitCode` and lets the process end after `server.stop()`; the port stays 54329 by default and `DEV_PG_PORT` overrides it. I ran it with `DEV_PG_PORT=54392`.
- **Files modified:** `apps/api/scripts/migrate-live.ts`
- **Committed in:** `95e246f`

### Additions beyond the plan text

- Series responses carry `inUse` (true after the first allocation) and `GET /v1/series` supports `includeArchived`; `GET /v1/services` supports `includeArchived` as in the plan's behavior list.
- PATCH of a series pre-selects the row `FOR UPDATE` (so a concurrent `allocateNumber` waits and the audit `before` is exact) and keeps the plan's guarded UPDATE as a second line of defense, instead of "UPDATE first, SELECT on zero rows".

---

**Total deviations:** 3 auto-fixed (1 missing critical, 2 blocking)
**Impact on plan:** none on scope; behavior matches every must_haves truth. One file outside `files_modified` (`apps/api/tsconfig.json`) was touched. No package, config, shared module or error code was added (`series_in_use` already existed in `ErrorCode`).

## Issues Encountered

- Tests ran with `TEST_PG_PORT=54391` and the live script with `DEV_PG_PORT=54392`; no postgres process started by this agent is still running (checked with `tasklist`).
- Git prints LF-to-CRLF warnings (autocrlf) on this Windows machine; stored content is unaffected.
- The `createSecondTenant` helper uses a fixed email, so it can run only once per database; the two new test files create the second tenant once in `beforeAll`.

## User Setup Required

None - no external service configuration required. The real SmartBill series prefix, pad width and last issued number are entered through `POST /v1/series` at go-live (carried STATE.md blocker, not part of this plan).

## Known Stubs

None. The throwing `allocateNumber` and `createSeries` stubs existed only in the RED commit `18b2e1d` and were replaced in `ed71d37`.

## Threat Flags

None beyond the planned surface. T-1-37 (no route writes `next_number`, PATCH guarded in the same UPDATE, DB CHECKs, audit row per change), T-1-38 (single UPDATE ... RETURNING on the caller's transaction, 20-way overlap proof, rollback test), T-1-39 (`unitPriceString`, NUMERIC(14,4), CHECK >= 0, JSON number rejected), T-1-40 (company filter on every query and in `allocateNumber`, second-tenant tests), T-1-41 (connection string never printed, `apps/api/.data/` ignored: `git check-ignore` exits 0 and `git status --porcelain apps/api/.data` is empty) are mitigated and tested. T-1-SC: no new package.

## Next Phase Readiness

- Phase 2's issue transaction calls `allocateNumber(tx, ctx, seriesId)` from `apps/api/src/modules/numbering/allocate.ts` and should do so late in the transaction, after the invoice content is validated; it must set `companies.fiscal_lock_date` under the same company-row lock as 01-06's guard. A service can be snapshotted by value from `GET /v1/services/:id` (`unitPrice`, `unitCode`, `vatCategory`, `vatRateEffective`).
- Open for go-live: the owner enters SmartBill's real series prefix, pad width and last issued number; the accountant confirms the 395000.00 threshold (01-06) and DAY/MON unit codes are checked in Phase 4.
- Plan 01-10 starts from a journal that ends at 0009; this plan is the last schema change of the phase.

## Self-Check: PASSED

- All created files exist on disk (the two schema files, migrations 0008 and 0009 with snapshots, catalog and numbering services, `allocate.ts`, both contracts, `scripts/migrate-live.ts`, the four test files and `docs/adr/0002-numbering.md`); `routes.ts` of both modules, `_journal.json`, `package.json` and `tsconfig.json` are modified.
- Commits `aa1dc9f`, `f805455`, `feb7e72`, `fea2d8f`, `18b2e1d`, `ed71d37`, `95e246f` are ancestors of HEAD; `git rev-list --count` from the plan base `c0dc1d4` gives 7.
- Acceptance criteria re-run: `grep -c roNameKey catalog/service.ts` = 3, `grep -c numeric schema/catalog.ts` = 2, the `createDb(... max: 20)` grep = 1, `pg_stat_activity` = 1, `pg_backend_pid` = 1, `next_number` in `allocate.ts` = 3, `nextNumberFromLastIssued` in `numbering/service.ts` = 3, `db:migrate-live` in `package.json` = 1; `drizzle-kit check` clean and `generate` prints "No schema changes"; `migrate-live` prints `applied=10 journal=10` on consecutive runs; `git check-ignore -q apps/api/.data/dev-pg` exits 0.
- Wave gate: `pnpm --filter @bh/api db:migrate-live && pnpm -r test && pnpm -r typecheck && pnpm lint` exits 0; no embedded Postgres started by this agent is still running.

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-18*
