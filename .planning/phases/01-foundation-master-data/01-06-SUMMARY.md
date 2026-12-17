---
phase: 01-foundation-master-data
plan: 06
subsystem: api
tags: [company-profile, vat-periods, effective-dating, fiscal-lock, bank-accounts, iban, fiscal-rules, drizzle, fastify, vitest]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-04 @bh/fiscal validators and resolvers (isValidFiscalCode, isValidVatNumber, normalizeIban/isValidIban, vatStatusOn, vatRateOn, normalizeRoText) and @bh/contracts/common; 01-05 recordAudit/pickFields and the migration journal up to 0003; 01-03 protected /v1 scope and module route plugins"
provides:
  - "GET/PUT /v1/company: validated PFA identity (CUI with check digit or 13-digit CNP format), registration number, CAEN, structured address (county/sector rule), audited as company.updated"
  - "company_vat_periods with GET/POST /v1/company/vat-periods, PATCH/DELETE /v1/company/vat-periods/:id and GET /v1/company/vat-status?date (404 no_regime_on_date when no period applies)"
  - "fiscal_lock_date guard (409 fiscal_lock) on every VAT period insert, edit and delete, taken under SELECT ... FOR UPDATE of the company row"
  - "vat_rates and fiscal_parameters dated reference tables with seed (19/9 then 21/11 from 2025-08-01; vat_exemption_threshold 300000.00 then 395000.00 from 2025-09-01, marked unconfirmed), GET /v1/fiscal/vat-rates?date, loadVatRates and loadFiscalParameter"
  - "company_bank_accounts with GET/POST /v1/company/bank-accounts, PATCH /:id, POST /:id/archive: IBAN in electronic format after mod-97, one active default, archive instead of delete"
  - "Migrations 0004-0006, contracts company.ts and fiscal-rules.ts, ADR 0001 effective dating"
affects: [01-08, 01-09, 01-10, phase-02-invoicing, phase-05-vat-threshold]

# Actuals (#2632)
actuals:
  tokens: 20000
  tasks: 3
  commits: 8

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Effective-dated data is start-date-only rows resolved only by @bh/fiscal (vatStatusOn / vatRateOn); services load rows and call the resolver, never a SQL ORDER BY LIMIT 1 copy"
    - "History guard: lock the company row FOR UPDATE inside the mutation transaction, then compare dates with fiscal_lock_date"
    - "Validation that needs @bh/fiscal lives in the API (PutCompanyBody = contract + superRefine); @bh/contracts stays dependency-free (zod only)"
    - "Archive, never delete, for records that can appear on issued documents (bank accounts)"
    - "Unique violation 23505 is detected through the drizzle error cause chain (isUniqueViolation) and mapped to 409 conflict"

key-files:
  created:
    - apps/api/src/db/schema/company.ts
    - apps/api/src/db/schema/fiscal-rules.ts
    - apps/api/drizzle/0004_vat_periods_fiscal_rules.sql
    - apps/api/drizzle/0005_seed_fiscal_rules.sql
    - apps/api/drizzle/0006_company_bank_accounts.sql
    - apps/api/drizzle/meta/0004_snapshot.json
    - apps/api/drizzle/meta/0005_snapshot.json
    - apps/api/drizzle/meta/0006_snapshot.json
    - apps/api/src/modules/company/profile-service.ts
    - apps/api/src/modules/company/vat-periods-service.ts
    - apps/api/src/modules/company/bank-accounts-service.ts
    - apps/api/src/modules/fiscal-rules/repo.ts
    - packages/contracts/src/company.ts
    - packages/contracts/src/fiscal-rules.ts
    - apps/api/test/company-profile.test.ts
    - apps/api/test/vat-periods.test.ts
    - apps/api/test/vat-lock.test.ts
    - apps/api/test/fiscal-rules.test.ts
    - apps/api/test/bank-accounts.test.ts
    - docs/adr/0001-effective-dating.md
  modified:
    - apps/api/src/modules/company/routes.ts
    - apps/api/src/modules/fiscal-rules/routes.ts
    - apps/api/drizzle/meta/_journal.json
    - apps/api/test/global-setup.ts

key-decisions:
  - "Fiscal code is stored digits-only: a 13-digit value is a CNP (format check), otherwise normalizeCui drops spaces and a leading RO before the check-digit test"
  - "A CNP-format fiscal code is masked (last four digits) in the company.updated audit payload because the audit trail is append-only and cannot be erased"
  - "PATCH of a VAT period validates the merged result, so demoting a payer needs an explicit vatNumber: null; both the old and the new validFrom must be after the lock date"
  - "Archived bank accounts cannot be edited (409) and archiving is idempotent (200, no second audit row); the IBAN is immutable, a new account is added instead"
  - "vat_rates and fiscal_parameters carry a surrogate uuid id besides the unique natural key"
  - "vat-rates response is flat: {date, standard, reduced, zero, exempt}; standard and reduced are null before the first dated row"

patterns-established:
  - "assertNotLocked / lockCompanyRow + refuseIfLocked: the single fiscal-lock guard for any later effective-dated company data"
  - "Dated reference lookups through repo.ts (loadVatRates, loadFiscalParameter) for every module that resolves a VAT rate (catalog in 01-09)"

requirements-completed: [BASE-02]  # copied verbatim from the plan frontmatter; the orchestrator decides when it reads Complete

coverage:
  - id: D1
    description: "The owner can save and read back the company profile (legal name, CUI or CNP-format fiscal code, registration number, CAEN, structured address, contact); cedilla is stored as comma-below; every change writes company.updated with before and after"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/company-profile.test.ts#PUT with a full valid body is read back unchanged and writes one company.updated audit row with before and after"
        status: pass
      - kind: integration
        ref: "apps/api/test/company-profile.test.ts#normalises cedilla to comma-below before storing"
        status: pass
    human_judgment: false
  - id: D2
    description: "Invalid fiscal code check digit, sector outside Bucharest, Bucharest without sector, unknown county, five-digit postal code, fiscalLockDate/entityType/unknown keys return 400 and change nothing"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/company-profile.test.ts#rejects fiscalLockDate, entityType and any unknown key with 400 and leaves the row unchanged"
        status: pass
      - kind: integration
        ref: "apps/api/test/company-profile.test.ts#rejects a sector outside Bucharest, a Bucharest address without a sector and an unknown county"
        status: pass
    human_judgment: false
  - id: D3
    description: "VAT status periods can be added, edited, deleted and listed by validFrom; the regime reads back correctly on each side of 2024-01-01 and 2027-01-01 (2023-12-31 404, 2026-12-31 non_payer, 2027-01-01 payer)"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/vat-periods.test.ts#reads the regime back on each side of the 2024-01-01 and 2027-01-01 boundaries"
        status: pass
      - kind: integration
        ref: "apps/api/test/vat-periods.test.ts#PATCH and DELETE work and every mutation is audited"
        status: pass
    human_judgment: false
  - id: D4
    description: "No regime is invented: a fresh seed and PUT /v1/company create no VAT period and the read-back is 404 no_regime_on_date; duplicate validFrom 409, payer without or with a bad VAT number 400"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/vat-periods.test.ts#invents no regime: a fresh seed has no period and reports no_regime_on_date"
        status: pass
      - kind: integration
        ref: "apps/api/test/vat-periods.test.ts#PUT /v1/company does not create a VAT period"
        status: pass
      - kind: integration
        ref: "apps/api/test/vat-periods.test.ts#validates the VAT number against the status"
        status: pass
    human_judgment: false
  - id: D5
    description: "fiscal_lock_date refuses insert, edit, delete and move of a VAT period at or before the lock date with 409 fiscal_lock and leaves the table unchanged; the next day is accepted; the check waits for a concurrent lock-date change"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/vat-lock.test.ts#refuses an insert on the lock date and accepts the next day"
        status: pass
      - kind: integration
        ref: "apps/api/test/vat-lock.test.ts#refuses PATCH and DELETE of a period at or before the lock date"
        status: pass
      - kind: integration
        ref: "apps/api/test/vat-lock.test.ts#a concurrent lock set and insert cannot both succeed on the same side of the lock"
        status: pass
    human_judgment: false
  - id: D6
    description: "VAT rates and the exemption threshold are dated data: 19.00/9.00 on 2025-07-31, 21.00/11.00 on 2025-08-01, zero and exempt 0.00; threshold 300000.00 on 2025-08-31 and 395000.00 on 2025-09-01"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/fiscal-rules.test.ts#on 2025-07-31 the standard rate is 19.00 and the reduced rate 9.00; zero and exempt are 0.00"
        status: pass
      - kind: integration
        ref: "apps/api/test/fiscal-rules.test.ts#loadFiscalParameter resolves the VAT exemption threshold around 2025-09-01"
        status: pass
    human_judgment: false
  - id: D7
    description: "Bank accounts: IBAN stored in electronic format after mod-97, duplicate 409, exactly one active default, archive clears the default and hides the account, no delete route, audit rows"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/bank-accounts.test.ts#stores an IBAN in electronic format"
        status: pass
      - kind: integration
        ref: "apps/api/test/bank-accounts.test.ts#keeps exactly one default: a new default replaces the old one"
        status: pass
      - kind: integration
        ref: "apps/api/test/bank-accounts.test.ts#archiving the default account clears its default flag and hides it from the default list"
        status: pass
    human_judgment: false
  - id: D8
    description: "Rows of another company are invisible: PATCH/DELETE/archive of a second tenant's VAT period or bank account by id return 404 and change nothing"
    requirement: BASE-02
    verification:
      - kind: integration
        ref: "apps/api/test/vat-periods.test.ts#another tenant's period id is 404 for PATCH and DELETE"
        status: pass
      - kind: integration
        ref: "apps/api/test/bank-accounts.test.ts#another tenant's account id is 404 for PATCH and archive"
        status: pass
    human_judgment: false
  - id: D9
    description: "The seeded 395000.00 VAT exemption threshold and its 2025-09-01 date are correct for Romanian law"
    verification: []
    human_judgment: true
    rationale: "RESEARCH A3: the figure and date are carried from project research and were not confirmed from an official source; an accountant must confirm before Phase 5 consumes the parameter"

# Metrics
duration: 25 min
completed: 2026-12-17
status: complete
plan_head_before: 7b087b5bac6ac02a3dfee181408c98d8af36e3da666a2c46ff5410b085a74dee
plan_head_after: efd46b9687a3872d88b96d111b871135d281d473663f8c9903256300d8643deb
commits: 8
---

# Phase 1 Plan 06: Company Profile, VAT Periods and Dated Fiscal Rules Summary

**Owner-only company profile (CUI/CNP-validated PFA identity and structured address), effective-dated VAT status periods read back through the single `@bh/fiscal` resolver and guarded by a `fiscal_lock_date` row-lock check, dated VAT rate and threshold tables, and IBAN bank accounts that are archived rather than deleted.**

## Performance

- **Duration:** about 25 min
- **Started:** 2026-12-17T19:18:00Z (approximate)
- **Completed:** 2026-12-17T19:44:00Z
- **Tasks:** 3 of 3 (all `tdd="true"`)
- **Files modified:** 24 (20 created, 4 modified; measured against the plan base)

## Accomplishments

- `PUT /v1/company` takes a strict body (no `fiscalLockDate`, `entityType` or unknown key), verifies the fiscal code (CUI check digit or 13-digit CNP format), enforces "sector only for county B and required there", normalises Romanian text, and updates under a row lock with a `company.updated` before/after audit row in the same transaction. `GET /v1/company` reads it back.
- VAT status periods are start-date-only rows (`UNIQUE(company_id, valid_from)`, `CHECK (payer = vat_number present)`). `GET /v1/company/vat-status?date` answers through `vatStatusOn` only: 404 `no_regime_on_date` before the first period, the new regime on its `validFrom`, the previous regime on the day before the next one (2026-12-31 versus 2027-01-01 tested). Nothing creates a period automatically; a test proves the fresh seed and `PUT /v1/company` leave the table empty.
- The fiscal-lock guard locks the company row (`SELECT ... FOR UPDATE`) and refuses (409 `fiscal_lock`) any insert, edit, delete or move whose old or new date is on or before `fiscal_lock_date`; a test holds a competing transaction open and shows the insert waits and then sees the new lock date.
- `vat_rates` and `fiscal_parameters` hold dated rows (19/9 then 21/11 from 2025-08-01; exemption threshold 300000.00 then 395000.00 from 2025-09-01). `GET /v1/fiscal/vat-rates?date`, `loadVatRates` and `loadFiscalParameter` serve them; the threshold seed row's source text says it is unconfirmed.
- `company_bank_accounts`: IBAN normalised to electronic format after mod-97, unique per company, a partial unique index allows one active default, archive clears the default and hides the account, and there is no delete route.
- ADR 0001 records the start-date-only decision, the lock guard and the `daterange + EXCLUDE` fallback.

## Task Commits

1. **Task 1: Company profile GET/PUT** - RED `c2ebdca` (test), GREEN `5f38069` (feat)
2. **Task 2: VAT periods, dated fiscal rules, fiscal-lock guard** - schema and seed `ed237d9` (chore, migrations 0004 and 0005), RED `fc0a4ab` (test), GREEN `66a52c3` (feat)
3. **Task 3: Bank accounts and ADR 0001** - schema `4ef92f2` (chore, migration 0006), RED `93cd49c` (test), GREEN `efd46b9` (feat)

**Plan metadata:** the `docs(01-06): complete company profile, VAT periods and fiscal rules plan` commit adding this SUMMARY.

## Files Created/Modified

See `key-files` in the frontmatter. Migrations: `0004_vat_periods_fiscal_rules` (three tables), `0005_seed_fiscal_rules` (custom SQL, seed rows), `0006_company_bank_accounts` (table, unique key, partial unique default index).

## Decisions Made

See `key-decisions` in the frontmatter.

## TDD Gate Compliance

`workflow.tdd_mode` is not enabled in `.planning/config.json`, so `gsd_run check tdd-red-evidence` was not run; the cycle was followed by hand with a `test(01-06)` commit before each `feat(01-06)` commit.

- **Task 1 RED (`c2ebdca`):** company-profile.test.ts ran against the empty route plugin and failed on assertions (404 instead of 200/400). Semantic assessment: a route-missing RED, not a deeper behavior RED, but the target tests executed and failed on the planned status codes, not on an import or fixture fault. GREEN (`5f38069`): 10 tests pass.
- **Task 2 RED (`fc0a4ab`):** the first RED attempt failed on `relation "company_vat_periods" does not exist` (a setup fault, INVALID_RED in spirit), so the tables and seed migration were committed first as `ed237d9` (chore) and the tests were rerun. They then failed on assertions (404 routes, `not implemented` from the throwing `loadVatRates`/`loadFiscalParameter` stubs). One guard test (`PUT /v1/company does not create a VAT period`) passed already at RED: it is a prohibition test over behavior that is absent by construction. GREEN (`66a52c3`): 28 tests pass in vat-periods, vat-lock, fiscal-rules, schema-invariants and route-auth.
- **Task 3 RED (`93cd49c`):** same approach, table in `4ef92f2`, tests failed on 404 assertions. GREEN (`efd46b9`): 9 bank-account tests pass.
- No REFACTOR commit was needed. Wave gate after the last commit: `pnpm -r test` (74 fiscal, 36 contracts, 101 api tests), `pnpm -r typecheck`, `pnpm lint` all exit 0.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Embedded test PostgreSQL stored text as WIN1252, so Romanian comma-below letters failed**
- **Found during:** Task 1 (first PUT with `București` returned 500: `character with byte sequence 0xc8 0x99 in encoding "UTF8" has no equivalent in encoding "WIN1252"`)
- **Issue:** on this Windows machine `initdb` defaulted to WIN1252, so ș/ț (U+0218-U+021B) could not be stored in the test database. Production uses a UTF8 Postgres, so this was a harness defect, but it hid every Romanian-text test.
- **Fix:** `initdbFlags: ['--encoding=UTF8', '--locale=C']` for the embedded server in `apps/api/test/global-setup.ts` (a file not listed in `files_modified`; it is a two-line harness fix). Plan 01-07 or later plans that start the same harness get UTF8 for free.
- **Files modified:** `apps/api/test/global-setup.ts`
- **Verification:** company-profile cedilla test and the full api suite pass.
- **Committed in:** `5f38069`

**2. [Rule 2 - Missing Critical] CNP-format fiscal code masked in the audit trail**
- **Found during:** Task 1 (audit payload design)
- **Issue:** the plan builds `{before, after}` from the editable columns, and `fiscalCode` can be a 13-digit CNP (RESEARCH A1). The audit table is append-only and cannot be erased, so a clear-text CNP there could never be removed.
- **Fix:** `maskForAudit` keeps only the last four digits when the stored fiscal code has 13 digits; a test asserts the full CNP never appears in the payload.
- **Files modified:** `apps/api/src/modules/company/profile-service.ts`, `apps/api/test/company-profile.test.ts`
- **Committed in:** `5f38069` (test in `c2ebdca`)

**3. [Rule 2 - Missing Critical] Archived bank account cannot be edited; archive is idempotent**
- **Found during:** Task 3 (state design)
- **Issue:** the plan does not say what PATCH of an archived account does. Editing a record that may be printed on issued invoices would defeat archiving, and a second archive should not write a second audit row.
- **Fix:** PATCH of an archived account returns 409 `conflict`; archiving an already archived account returns 200 unchanged without an audit row.
- **Files modified:** `apps/api/src/modules/company/bank-accounts-service.ts`
- **Committed in:** `efd46b9`

---

**Total deviations:** 3 auto-fixed (1 blocking, 2 missing critical)
**Impact on plan:** none on scope. One file outside `files_modified` (`test/global-setup.ts`) was touched for the encoding fix; every other file is listed in the plan. No new package was installed.

## Issues Encountered

- Port conflict: the test harness's default embedded Postgres port (54340) was already bound by the parallel plan 01-07 worktree, which made `vitest` report an empty "Unhandled Error". I ran every test command with `TEST_PG_PORT=54361`; no code change. Parallel worktrees should use distinct `TEST_PG_PORT` values.
- The first RED for Task 2 failed on a missing table rather than on behavior; resolved by committing the schema first (see TDD Gate Compliance).
- The vat-periods audit assertion initially compared against rows written by earlier tests in the same database; the test now compares only the rows added by that test.
- Git prints LF-to-CRLF warnings (autocrlf) on this Windows machine; stored content is unaffected.

## User Setup Required

None. No external service configuration; no new packages.

## Known Stubs

None. The throwing `loadVatRates`/`loadFiscalParameter` stubs existed only in the RED commit `fc0a4ab` and were replaced in `66a52c3`.

## Threat Flags

None beyond the planned surface. Mitigations in place and tested: T-1-22 (every query filters by `ctx.companyId`; cross-tenant 404 tests for VAT periods and bank accounts), T-1-23 (fiscal-lock guard under a company-row lock, audit row per change), T-1-24 (strict `PutCompanyRequest`, 400 and unchanged row for `fiscalLockDate`/`entityType`/unknown keys), T-1-25 (`isValidIban`, `isValidVatNumber`, `isValidFiscalCode` before persistence plus the DB CHECK for payer implies VAT number), T-1-SC (no new packages). New routes are covered automatically by `route-auth` and the new tables by `schema-invariants`.

## Next Phase Readiness

- Plan 01-09 (catalog) resolves VAT rates through `loadVatRates(db)` plus `vatRateOn` from `@bh/fiscal`; Phase 2's issue transaction must set `companies.fiscal_lock_date` and hold the same company-row lock (`SELECT ... FOR UPDATE`) so the guard stays race-free.
- STATE.md accountant-review item remains open: confirm the 395000.00 lei threshold and its 2025-09-01 date (seed source text marks it unconfirmed) before Phase 5.
- The migration journal now ends at 0006; plan 01-07 adds no migration, so the next number is 0007.
- When several worktrees run the test harness at once, give each its own `TEST_PG_PORT`.

## Self-Check: PASSED

- Created files verified on disk: the two schema files, three migrations and snapshots, three services, `fiscal-rules/repo.ts`, two contracts files, five test files and `docs/adr/0001-effective-dating.md`.
- Commits `c2ebdca`, `5f38069`, `ed237d9`, `fc0a4ab`, `66a52c3`, `4ef92f2`, `93cd49c`, `efd46b9` are ancestors of HEAD; `git rev-list --count` from the plan base `7b087b5` gives 8.
- Acceptance criteria re-run: `grep -c "company.updated" profile-service.ts` = 1, `grep -c vatStatusOn vat-periods-service.ts` = 3, `grep -c "395000.00" 0005_seed_fiscal_rules.sql` = 2, `grep -c isValidIban bank-accounts-service.ts` = 2, ADR has Context, Decision and Consequences headings; `pnpm -r test`, `pnpm -r typecheck`, `pnpm lint` exit 0.
- No embedded Postgres started by this agent remains running (the process on port 54340 belongs to another worktree).

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-17*
