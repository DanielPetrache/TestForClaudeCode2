---
phase: 01-foundation-master-data
verified: 2026-12-18T18:20:00Z
status: human_needed
score: 5/5 must-haves verified
covered_files: [".planning/phases/01-foundation-master-data/01-01-PLAN.md",".planning/phases/01-foundation-master-data/01-01-SUMMARY.md",".planning/phases/01-foundation-master-data/01-02-PLAN.md",".planning/phases/01-foundation-master-data/01-02-SUMMARY.md",".planning/phases/01-foundation-master-data/01-03-PLAN.md",".planning/phases/01-foundation-master-data/01-03-SUMMARY.md",".planning/phases/01-foundation-master-data/01-04-PLAN.md",".planning/phases/01-foundation-master-data/01-04-SUMMARY.md",".planning/phases/01-foundation-master-data/01-05-PLAN.md",".planning/phases/01-foundation-master-data/01-05-SUMMARY.md",".planning/phases/01-foundation-master-data/01-06-PLAN.md",".planning/phases/01-foundation-master-data/01-06-SUMMARY.md",".planning/phases/01-foundation-master-data/01-07-PLAN.md",".planning/phases/01-foundation-master-data/01-07-SUMMARY.md",".planning/phases/01-foundation-master-data/01-08-PLAN.md",".planning/phases/01-foundation-master-data/01-08-SUMMARY.md",".planning/phases/01-foundation-master-data/01-09-PLAN.md",".planning/phases/01-foundation-master-data/01-09-SUMMARY.md",".planning/phases/01-foundation-master-data/01-10-PLAN.md",".planning/phases/01-foundation-master-data/01-10-SUMMARY.md","apps/api/drizzle.config.ts","apps/api/drizzle/0000_identity.sql","apps/api/drizzle/0001_audit_events.sql","apps/api/drizzle/0002_audit_immutable.sql","apps/api/drizzle/0003_refresh_tokens.sql","apps/api/drizzle/0004_vat_periods_fiscal_rules.sql","apps/api/drizzle/0005_seed_fiscal_rules.sql","apps/api/drizzle/0006_company_bank_accounts.sql","apps/api/drizzle/0007_clients.sql","apps/api/drizzle/0008_services.sql","apps/api/drizzle/0009_numbering_series.sql","apps/api/package.json","apps/api/scripts/capture-anaf-fixtures.ts","apps/api/scripts/migrate-live.ts","apps/api/src/app.ts","apps/api/src/cli/seed-owner.ts","apps/api/src/cli/smoke.ts","apps/api/src/config.ts","apps/api/src/db/client.ts","apps/api/src/db/migrate.ts","apps/api/src/db/schema/audit.ts","apps/api/src/db/schema/catalog.ts","apps/api/src/db/schema/clients.ts","apps/api/src/db/schema/company.ts","apps/api/src/db/schema/fiscal-rules.ts","apps/api/src/db/schema/identity.ts","apps/api/src/db/schema/numbering.ts","apps/api/src/main.ts","apps/api/src/modules/anaf/cache.ts","apps/api/src/modules/anaf/deps.ts","apps/api/src/modules/anaf/http-adapter.ts","apps/api/src/modules/anaf/index.ts","apps/api/src/modules/anaf/mapper.ts","apps/api/src/modules/anaf/port.ts","apps/api/src/modules/anaf/routes.ts","apps/api/src/modules/catalog/routes.ts","apps/api/src/modules/catalog/service.ts","apps/api/src/modules/clients/anaf-verify.ts","apps/api/src/modules/clients/repo.ts","apps/api/src/modules/clients/routes.ts","apps/api/src/modules/clients/service.ts","apps/api/src/modules/clients/view.ts","apps/api/src/modules/company/bank-accounts-service.ts","apps/api/src/modules/company/profile-service.ts","apps/api/src/modules/company/routes.ts","apps/api/src/modules/company/vat-periods-service.ts","apps/api/src/modules/fiscal-rules/repo.ts","apps/api/src/modules/fiscal-rules/routes.ts","apps/api/src/modules/identity/routes.ts","apps/api/src/modules/numbering/allocate.ts","apps/api/src/modules/numbering/routes.ts","apps/api/src/modules/numbering/service.ts","apps/api/src/platform/audit/record.ts","apps/api/src/platform/auth/context.ts","apps/api/src/platform/auth/jwt.ts","apps/api/src/platform/auth/password.ts","apps/api/src/platform/auth/plugin.ts","apps/api/src/platform/auth/refresh-tokens.ts","apps/api/src/platform/crypto/field-encryption.ts","apps/api/src/platform/deps.ts","apps/api/src/platform/http/errors.ts","apps/api/src/platform/jobs/purge-refresh-tokens.ts","apps/api/src/platform/jobs/queues.ts","apps/api/src/platform/jobs/runner.ts","apps/api/test/anaf-live.test.ts","apps/api/test/anaf-lookup.test.ts","apps/api/test/anaf-mapper.test.ts","apps/api/test/anaf-route.test.ts","apps/api/test/audit.test.ts","apps/api/test/auth-login.test.ts","apps/api/test/auth-refresh.test.ts","apps/api/test/bank-accounts.test.ts","apps/api/test/clients-anaf-diff.test.ts","apps/api/test/clients-concurrency.test.ts","apps/api/test/clients-crud.test.ts","apps/api/test/clients-manual.test.ts","apps/api/test/company-profile.test.ts","apps/api/test/field-encryption.test.ts","apps/api/test/fiscal-rules.test.ts","apps/api/test/fixtures/anaf/bad-request.json","apps/api/test/fixtures/anaf/found-14399840-bucuresti.json","apps/api/test/fixtures/anaf/found-2816464-bacau.json","apps/api/test/fixtures/anaf/found-5022670-cluj.json","apps/api/test/fixtures/anaf/not-found-99999999.json","apps/api/test/global-setup.ts","apps/api/test/helpers/app.ts","apps/api/test/helpers/auth.ts","apps/api/test/helpers/clients.ts","apps/api/test/helpers/db.ts","apps/api/test/helpers/fake-anaf.ts","apps/api/test/jobs.test.ts","apps/api/test/log-redaction.test.ts","apps/api/test/migrations.test.ts","apps/api/test/numbering-concurrency.test.ts","apps/api/test/route-auth.test.ts","apps/api/test/schema-invariants.test.ts","apps/api/test/seed-owner.test.ts","apps/api/test/series.test.ts","apps/api/test/services.test.ts","apps/api/test/tracer.test.ts","apps/api/test/vat-lock.test.ts","apps/api/test/vat-periods.test.ts","apps/api/tsconfig.json","apps/api/vitest.config.ts","deploy/.env.example","deploy/.gitattributes","deploy/Caddyfile","deploy/Dockerfile","deploy/README.md","deploy/docker-compose.yml","deploy/scripts/backup.sh","deploy/scripts/restore-test.sh","deploy/scripts/smoke-compose.sh","docs/adr/0001-effective-dating.md","docs/adr/0002-numbering.md","docs/adr/0003-client-types.md","docs/adr/0004-transactional-outbox.md","packages/contracts/package.json","packages/contracts/src/anaf.ts","packages/contracts/src/auth.ts","packages/contracts/src/catalog.ts","packages/contracts/src/clients.ts","packages/contracts/src/common.ts","packages/contracts/src/company.ts","packages/contracts/src/errors.ts","packages/contracts/src/fiscal-rules.ts","packages/contracts/src/health.ts","packages/contracts/src/numbering.ts","packages/contracts/test/common.test.ts","packages/contracts/test/health.test.ts","packages/contracts/tsconfig.json","packages/contracts/vitest.config.ts","packages/fiscal/package.json","packages/fiscal/src/client-diff.ts","packages/fiscal/src/cnp.ts","packages/fiscal/src/cui.ts","packages/fiscal/src/dates.ts","packages/fiscal/src/iban.ts","packages/fiscal/src/money.ts","packages/fiscal/src/number-format.ts","packages/fiscal/src/ro-text.ts","packages/fiscal/src/vat-resolve.ts","packages/fiscal/test/client-diff.test.ts","packages/fiscal/test/cnp.test.ts","packages/fiscal/test/cui.test.ts","packages/fiscal/test/dates.test.ts","packages/fiscal/test/iban.test.ts","packages/fiscal/test/money.test.ts","packages/fiscal/test/number-format.test.ts","packages/fiscal/test/ro-text.test.ts","packages/fiscal/test/vat-resolve.test.ts","packages/fiscal/tsconfig.json","packages/fiscal/vitest.config.ts"]
covered_digest: "v4:sha256:9c2c44adfc53898342c7576e1b29a6d2e09385a614e94c0510224bde144aa611"
behavior_unverified: 0
overrides_applied: 0
human_verification:
  - test: "Run the opt-in live ANAF smoke: ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live (sends only the public CUI 14399840)"
    expected: "Lookup returns status found with countyCode B. This proves the real ANAF v9 endpoint (https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva) still matches the request shape and the mapper; every automated ANAF test uses recorded fixtures or a fake."
    why_human: "External-service integration. The live test is skipped in every normal run, and it needs network access to ANAF, which the verifier does not exercise (Success Criterion 2, CUI autofill)."
  - test: "Create the real deploy secrets (deploy/.env with POSTGRES_PASSWORD, JWT_SECRET, DATA_ENCRYPTION_KEY) and the real backup key (BACKUP_KEY_FILE outside the repo), keep a second copy of the backup key in the owner's password manager, bring the stack up, seed the real owner, and run one encrypted backup plus decrypting restore-test"
    expected: "Stack healthy through Caddy; backup.sh leaves one bh-*.dump.gpg; restore-test.sh prints RESTORE OK. The backup key exists in two places that are neither the repo nor the backup directory."
    why_human: "Real secrets and the key's second copy cannot be created or checked programmatically (D-11, D-12). The compose smoke with throwaway secrets passed (deploy/smoke-result.log), but that does not prove the owner's real key custody."
  - test: "Have the accountant confirm the seeded VAT exemption threshold: 395000.00 valid from 2025-09-01 (and the 300000.00 row from 2025-01-01) in migration 0005_seed_fiscal_rules.sql"
    expected: "Amount and effective date confirmed or corrected by a new dated fiscal_parameters row. The migration source text itself marks both rows UNCONFIRMED."
    why_human: "A legal fact that the codebase cannot confirm. Nothing in Phase 1 reads the parameter, but Phase 5 will (ceiling tracker)."
  - test: "At go-live, create the real SmartBill invoice and proforma series through POST /v1/series using SmartBill's actual last issued numbers, then read GET /v1/series/:id/next for each"
    expected: "The previewed next number equals SmartBill's last issued number + 1, with SmartBill's real prefix and pad width. Check this against one real SmartBill document, because a prefix mismatch would print a wrong invoice number."
    why_human: "The real SmartBill values exist only on the owner's SmartBill account. The seeding logic itself is verified (42 gives 'ABC 0043')."
---

# Phase 1: Foundation & Master Data Verification Report

**Phase Goal:** The owner's company, clients, services catalog and numbering series exist as trustworthy, effective-dated master data behind an owner-only API, on the fiscal foundation (company-scoped schema, decimal money handling, job/outbox runner, dated fiscal rules, audit table, deploy skeleton) that every later phase builds on.
**Verified:** 2026-12-18T18:20:00Z
**Status:** human_needed
**Re-verification:** No, initial verification

## Goal Achievement

Every automated check passes. The 4 ROADMAP Success Criteria and the foundation clause of the goal are backed by code I read and by tests I ran myself, not only by SUMMARY.md. The status is `human_needed` because four checks cannot be done by a program (live ANAF, real secrets and backup-key custody, accountant confirmation of the threshold, real SmartBill series values). None of them is a gap in the code.

### Observable Truths

| #   | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| SC1 | User can save and update the company profile (PFA identity, CUI, address, IBAN) and define VAT status periods with effective dates, and the regime in force on any date reads back correctly | ✓ VERIFIED | `profile-service.ts`, `bank-accounts-service.ts`, `vat-periods-service.ts` and the `/company*` routes are registered inside the protected scope in `app.ts`. `vatStatusOn` in `packages/fiscal/src/vat-resolve.ts` picks the greatest `validFrom <= date`, and `GET /v1/company/vat-status` calls it. It returns 404 `no_regime_on_date` before the first period. The DB enforces `UNIQUE(company_id, valid_from)` and the CHECK `(status='payer') = (vat_number is not null)`. `vat-periods.test.ts` covers the 2024-01-01 and 2027-01-01 boundaries and `company-profile.test.ts` covers the profile. IBAN lives in `company_bank_accounts` (`bank-accounts.test.ts`). `vat-lock.test.ts` shows the fiscal lock refuses insert, patch and delete at or before `fiscal_lock_date`, including a concurrent case. The 2025-07-31 and 2025-08-01 boundary is covered by `fiscal-rules.test.ts`. |
| SC2 | User can create and edit clients with a structured address (county, sector for Bucharest), and entering a CUI autofills the client's details from the public ANAF API | ✓ VERIFIED (live ANAF routed to human) | Migration `0007_clients.sql` has CHECKs: county required for RO, sector 1-6 exactly when county is B, no county on a foreign address, per-type CUI and CNP rules, and partial unique `(company_id, cui)`. `GET /v1/anaf/company-lookup` is gated by `isValidCui` and returns a proposal. It writes nothing. The real adapter is `createHttpAnafLookup`, which POSTs to the v9 URL (default in `config.ts`) with a throttle of at least 1100 ms, an 8 s timeout, a 256 KB body cap, an echo check, and a cache of `found` only. `clients/service.ts` marks a client verified only after the server's own lookup returns found. `anaf-diff` writes nothing, and CNP is stored only as AES-256-GCM ciphertext bound to the client id. Tests: `anaf-lookup`, `anaf-mapper`, `anaf-route`, `clients-crud`, `clients-manual`, `clients-anaf-diff`, `clients-concurrency`. The live ANAF smoke (`anaf-live.test.ts`) is the one skipped test, and it is a human item. |
| SC3 | User can create and manage a services catalog where each service has a name, price and VAT rate | ✓ VERIFIED | `catalog/service.ts` has list, create, patch, archive and restore. The table has `unit_price numeric(14,4)` with a `>= 0` CHECK and stores a `vat_category`, never a rate. The response's `vatRateEffective` is resolved from the dated `vat_rates` table through `loadVatRates` and `vatRateOn` for today in Bucharest. `services.test.ts` covers price bounds ('0' and '9999999999.9999' accepted, '-0.01', '10000000000' and '10.12345' rejected, JSON numbers rejected), cedilla normalisation, name uniqueness among active services, the 2025-07-31 and 2025-08-01 rate boundary, and that the table has no rate column. |
| SC4 | User can configure numbering series and seed the counter from SmartBill's last issued number, so the next issued invoice continues the existing sequence | ✓ VERIFIED (real values routed to human) | `numbering/service.ts` computes the seed with `nextNumberFromLastIssued`, so 42 gives 43 and 'ABC 0043'. `allocateNumber` is a single `UPDATE numbering_series SET next_number = next_number + 1 ... RETURNING` inside the caller's transaction, with no database sequence. `patchSeries` takes a row lock and the UPDATE repeats the guard `next_number = initial_next_number`, so a series that has issued a number returns 409 `series_in_use`. `numbering-concurrency.test.ts` runs 20 transactions that are open at the same time and gets 43..62 with no gap and no duplicate, and a rolled-back allocation burns no number. `series.test.ts` shows the contract is strict and there is no route that writes the counter. |
| F | Fiscal foundation: company-scoped schema, decimal money, job/outbox runner, dated fiscal rules, audit table, deploy skeleton, all behind an owner-only API | ✓ VERIFIED | Owner-only: `authPlugin` is registered first in the `/v1` scope. `route-auth.test.ts` walks `app.registeredRoutes` and finds 401 on every route outside the four public ones, and finds no signup route. Tenancy and decimals: `schema-invariants.test.ts` checks `company_id NOT NULL` references `companies(id)` and no float or double column. Money: `D()` and `roundMoney` in `packages/fiscal/src/money.ts` use decimal.js with ROUND_HALF_UP, and `parseFloat` is banned by lint with 0 hits in source. Jobs: `runner.ts` uses `boss.send(..., { db: fromDrizzle(tx, sql) })`. `jobs.test.ts` shows no job survives a rolled-back transaction, a committed one is worked, and the purge is scheduled for 03:15 Europe/Bucharest. Dated rules: migration `0005_seed_fiscal_rules.sql` seeds `vat_rates` (19/9 then 21/11 from 2025-08-01) as data, and ADR 0001 documents the dating. Audit: trigger `audit_events_immutable` blocks UPDATE, DELETE and TRUNCATE (`audit.test.ts`), and `recordAudit` rejects secret keys at any depth. Deploy: see the plan 01-10 row below. |

**Score:** 5/5 truths verified (0 present, behavior-unverified)

### Plan-level must-haves (all 10 plans)

Every PLAN truth was checked against the code and the tests that ran green in my own run. The notable ones:

| Plan | Truth (abbreviated) | Status | Evidence |
| ---- | ------------------- | ------ | -------- |
| 01-01 | Owner approved the package list, gpg and the two non-stack packages | ✓ VERIFIED | Checkpoint plan with no code. The pinned packages in the lockfile match the approved list (SUMMARY records the approval). |
| 01-02 | /health and /ready on a migrated database; per-file template-clone DB; smoke; lockfile install | ✓ VERIFIED | `tracer.test.ts` passes. Typecheck and lint exit 0. |
| 01-03 | Single seed, no signup, 15-minute JWT, uniform 401, login rate limit, owner-only, no secrets in logs | ✓ VERIFIED | `seed-owner.ts` takes `LOCK TABLE users` and refuses when a user exists. `seed-owner`, `auth-login`, `route-auth` and `log-redaction` tests pass. |
| 01-04 | Pure fiscal library | ✓ VERIFIED | 74 fiscal tests pass (money, CUI, CNP, IBAN, ro-text, vat-resolve, number-format, client-diff). |
| 01-05 | Append-only audit, refresh rotation with reuse detection, transactional outbox | ✓ VERIFIED | `audit.test.ts`, `auth-refresh.test.ts` and `jobs.test.ts` pass. They cover the 30-day expiry boundary, token-family revocation, and the hash-only token store. |
| 01-06 | Company, VAT periods with fiscal lock, rates, bank accounts, tenant isolation | ✓ VERIFIED | See SC1. Both prohibitions (lock, no invented regime) have passing tests. |
| 01-07 | ANAF lookup port | ✓ VERIFIED | See SC2. The prohibition (no 13-digit CNP or foreign id sent) is enforced twice: in the route and in the adapter. |
| 01-08 | Clients | ✓ VERIFIED | See SC2. All four prohibitions have passing tests (no plaintext CNP, no overwrite from ANAF, verified only on found, no individual or foreign id to ANAF). |
| 01-09 | Services, series, allocateNumber, live schema apply | ✓ VERIFIED | See SC3 and SC4. All four prohibitions have passing tests. `migrations.test.ts` shows the journal lists 0000 to 0009 and a second run applies nothing. `migrate-live.ts` exists, but I did not run it against a live development database. |
| 01-10 | Three-service compose, encrypted backup, decrypting restore, key custody | ✓ VERIFIED (static) / human for real keys | Compose has exactly postgres, api and caddy. Only caddy publishes ports. The required secrets use `:?`. The Dockerfile CMD runs `src/db/migrate.ts` and then `main.ts`, so migrations are applied before listen. `backup.sh` streams `pg_dump -Fc` into `gpg --symmetric` (AES-256), refuses a key inside the repo or the backup directory before any Docker call, and rejects a plaintext PGDMP magic. `deploy/smoke-result.log` (git-ignored, written 2026-12-18T17:40Z) contains SMOKE OK, ENCRYPTED OK, TAMPER REJECTED and RESTORE OK tables=12. I did not re-run Docker. This is the orchestrator's evidence plus my static reading of the scripts. |

### Required Artifacts

`verify.artifacts` against all 9 plans that declare artifacts: 45/45 passed, with no missing files and no stubs. Plan 01-01 declares none.

| Plan | Result |
| ---- | ------ |
| 01-02 | 5/5 |
| 01-03 | 5/5 |
| 01-04 | 5/5 |
| 01-05 | 5/5 |
| 01-06 | 5/5 |
| 01-07 | 5/5 |
| 01-08 | 4/4 |
| 01-09 | 5/5 |
| 01-10 | 6/6 |

### Key Link Verification

`verify.key-links`: 29/29 verified across plans 01-02 to 01-10 (3, 3, 2, 4, 4, 3, 3, 3 and 4). I also confirmed in `app.ts` that all six module plugins (`companyRoutes`, `fiscalRulesRoutes`, `anafRoutes`, `clientsRoutes`, `catalogRoutes`, `numberingRoutes`) are registered inside the authenticated `/v1` scope.

### Data-Flow Trace (Level 4)

| Artifact | Data Variable | Source | Produces Real Data | Status |
| -------- | ------------- | ------ | ------------------ | ------ |
| `GET /v1/company/vat-status` | `period` | Drizzle select on `company_vat_periods`, then `vatStatusOn` | Yes | ✓ FLOWING |
| `GET /v1/services` `vatRateEffective` | `rates` | `loadVatRates(db)` reads the `vat_rates` table seeded by migration 0005 | Yes | ✓ FLOWING |
| `GET /v1/series/:id/next` | `row.nextNumber` | Drizzle select on `numbering_series` | Yes | ✓ FLOWING |
| `GET /v1/anaf/company-lookup` | `result.company` | `createHttpAnafLookup` fetch to ANAF v9, then `mapAnafFound` | Yes (fixtures in tests, live is a human item) | ✓ FLOWING |
| Client `cnpMasked` | `decryptField(...)` | `clients.cnp_encrypted` ciphertext | Yes | ✓ FLOWING |

### Behavioral Spot-Checks

I ran the full workspace test command once (not once per truth) with `TEST_PG_PORT=54392`.

| Behavior | Command | Result | Status |
| -------- | ------- | ------ | ------ |
| All workspace tests | `TEST_PG_PORT=54392 pnpm test` | fiscal 74/74, contracts 36/36, api 347 passed and 1 skipped (`anaf-live`, opt-in), 26 files passed, EXIT 0 | ✓ PASS |
| Typecheck | `pnpm -r typecheck` | EXIT 0 for contracts, fiscal and api | ✓ PASS |
| Lint | `pnpm lint` | EXIT 0 | ✓ PASS |
| Concurrent numbering, rollback burns no number, 5 fiscal-lock cases, append-only audit, token-family reuse revocation, outbox rollback | Named tests in `numbering-concurrency`, `vat-lock`, `audit`, `auth-refresh` and `jobs` (inside the full run above) | All pass | ✓ PASS |

No Postgres process was left running by this run. The `tasklist` check showed no postgres or node processes.

### Probe Execution

Step 7c: SKIPPED. No `scripts/*/tests/probe-*.sh` files exist, and no PLAN declares probes. The compose smoke script is covered under plan 01-10 above.

### Requirements Coverage

| Requirement | Source Plans | Description | Status | Evidence |
| ----------- | ------------ | ----------- | ------ | -------- |
| BASE-02 | 01-01, 01-02, 01-03, 01-04, 01-05, 01-06, 01-10 | Company profile (PFA, CUI, address, IBAN, VAT status periods with effective dates) | ✓ SATISFIED | SC1 |
| BASE-03 | 01-01, 01-04, 01-05, 01-07, 01-08, 01-10 | Clients with structured address and CUI autofill from the public ANAF API | ✓ SATISFIED (live ANAF is a human item) | SC2 |
| BASE-04 | 01-01, 01-04, 01-05, 01-09, 01-10 | Services catalog (name, price, VAT rate) | ✓ SATISFIED | SC3 |
| BASE-05 | 01-01, 01-04, 01-05, 01-09, 01-10 | Numbering series seeded from SmartBill | ✓ SATISFIED (real values are a human item) | SC4 |

Cross-reference: the requirement IDs in the PLAN frontmatter are exactly BASE-02, BASE-03, BASE-04 and BASE-05. ROADMAP Phase 1 and the REQUIREMENTS.md traceability table map the same four IDs to Phase 1. **Orphaned requirements: none.** BASE-01 is mapped to Phase 3 in both places, so it is correctly absent here. REQUIREMENTS.md still shows these four as `Pending` and unchecked, and `ROADMAP.md` still has the Phase 1 box unchecked. The orchestrator should update both when it closes the phase.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
| ---- | ---- | ------- | -------- | ------ |
| (debt-marker grep over `apps`, `packages`, `deploy`, `docs`) | - | TBD, FIXME, XXX: 0 hits. TODO, HACK, PLACEHOLDER, "not yet implemented": 0 hits. `parseFloat`: 0 hits. | none | - |
| `apps/api/drizzle/0005_seed_fiscal_rules.sql` | 9-11 | Seeded threshold rows are marked UNCONFIRMED in their own `source` text | Warning (human item 3) | Not consumed in Phase 1. It must be confirmed before Phase 5. |

Code-review findings (`01-REVIEW.md`, 0 critical, 7 warnings, 10 info, all `open`) are not goal-blocking for Phase 1's truths. I read the ones that touch must-haves. Two deserve attention before the phases that depend on them:

- **WR-02:** The client list is silently capped at 50 rows with no `truncated` or `hasMore` signal (`clients/repo.ts`). It affects client selection in Phase 2 and 3.
- **WR-04 and IN-07:** The unhandled-error logger can emit Drizzle `params`, and individual clients' personal data goes into the append-only audit table. Neither breaks a Phase 1 prohibition. The client CNP is stored only as ciphertext and is excluded from audit payloads (tested). Both are GDPR hygiene to triage.

WR-01 (CORS methods) matters when the web client is added.

### Human Verification Required

#### 1. Live ANAF smoke

**Test:** `ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live`
**Expected:** `found` for CUI 14399840 with countyCode B.
**Why human:** The only test against the real ANAF service is opt-in and skipped by default, and the verifier does not exercise external services.

#### 2. Real secrets and backup-key custody

**Test:** Create the real `deploy/.env` and `BACKUP_KEY_FILE`, store a second copy of the key in the password manager, bring the stack up and run backup.sh then restore-test.sh.
**Expected:** Stack healthy, one encrypted dump, RESTORE OK, key kept in two places outside the repo and the backups.
**Why human:** Key custody is a human act (D-11, D-12). The throwaway-secret smoke passed.

#### 3. Accountant confirmation of the VAT exemption threshold

**Test:** Confirm 395000.00 from 2025-09-01 (and 300000.00 from 2025-01-01).
**Expected:** Confirmed, or corrected with a new dated `fiscal_parameters` row.
**Why human:** A legal fact. The migration marks it UNCONFIRMED, and Phase 5 consumes it.

#### 4. Real SmartBill series at go-live

**Test:** Create the real series with SmartBill's last issued numbers and read the next-number preview.
**Expected:** The preview equals SmartBill's last number + 1 with the right prefix and pad width.
**Why human:** The real values are only on the owner's SmartBill account.

### Gaps Summary

No gaps. All four ROADMAP Success Criteria and the foundation clause are met in the code and proven by a green run I executed myself (api 347 passed and 1 opt-in skip, fiscal 74, contracts 36, typecheck and lint clean). The artifacts and key links pass the tool checks, and no stubs, debt markers or orphaned requirements exist. Every PLAN prohibition has a wired, passing test. Nothing was deferred to a later phase.

The `human_needed` status comes only from the four checks above. The new-database-seeded `fiscal_parameters` threshold is the only item with a possible code consequence, because a wrong value would have to be corrected before Phase 5.

---

_Verified: 2026-12-18T18:20:00Z_
_Verifier: Claude (gsd-verifier)_
