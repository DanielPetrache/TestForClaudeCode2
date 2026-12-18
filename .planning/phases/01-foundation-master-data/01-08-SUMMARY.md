---
phase: 01-foundation-master-data
plan: 08
subsystem: clients
tags: [clients, anaf, cui, cnp, aes-256-gcm, drizzle, fastify, zod, vitest, tdd]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-07 AnafLookupPort/getAnafLookup and the offline fake; 01-06 company module pattern (ctx filtering, audit, 23505 mapping, archive) and migrations to 0006; 01-05 recordAudit/pickFields; 01-04 normalizeCui/isValidCui/isValidCnpFormat/diffClient; 01-02 AppDeps/AppError/buildTestApp"
provides:
  - "clients table (three types, 11 CHECK constraints, partial unique (company_id, cui) including archived rows), migration 0007"
  - "encryptField/decryptField: AES-256-GCM, 'v1:' versioned, AAD-bound (apps/api/src/platform/crypto/field-encryption.ts)"
  - "GET/POST /v1/clients, GET/PATCH /v1/clients/:id, POST /v1/clients/:id/archive|restore|anaf-diff"
  - "@bh/contracts/clients: CreateClientRequest (discriminated on clientType), PatchClientRequest, Client, ClientListQuery/Response, ClientConflictResponse, AnafDiffResponse, ClientWarning"
  - "ANAF-verified save (D-03 fallback) and read-only diff-and-confirm (D-02); verification attested only by the server's own found lookup"
  - "ADR 0003 for the three client types; test helper test/helpers/clients.ts"
affects: [01-09, 01-10, phase-02-invoicing, phase-04-efactura]

# Actuals (#2632)
actuals:
  tokens: 24700
  tasks: 3
  commits: 6

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Field-level encryption with the row id as AAD; responses carry hasCnp plus a last-four mask, the audit payload only hasCnp"
    - "External lookup before the write transaction; DuplicateCui thrown inside the transaction and turned into a 409 (with one follow-up SELECT) after it has rolled back"
    - "PATCH locks the row FOR UPDATE, merges the present fields, validates the merged address with the contract schema, and writes only the present columns"
    - "Verification columns are set only from a found result for the CUI the client ends up with; an unverified CUI change clears them"

key-files:
  created:
    - apps/api/src/db/schema/clients.ts
    - apps/api/drizzle/0007_clients.sql
    - apps/api/drizzle/meta/0007_snapshot.json
    - apps/api/src/platform/crypto/field-encryption.ts
    - apps/api/src/modules/clients/service.ts
    - apps/api/src/modules/clients/repo.ts
    - apps/api/src/modules/clients/view.ts
    - apps/api/src/modules/clients/anaf-verify.ts
    - packages/contracts/src/clients.ts
    - apps/api/test/field-encryption.test.ts
    - apps/api/test/clients-crud.test.ts
    - apps/api/test/clients-manual.test.ts
    - apps/api/test/clients-anaf-diff.test.ts
    - apps/api/test/clients-concurrency.test.ts
    - apps/api/test/helpers/clients.ts
    - docs/adr/0003-client-types.md
  modified:
    - apps/api/src/modules/clients/routes.ts
    - apps/api/drizzle/meta/_journal.json

key-decisions:
  - "PATCH is flat (street, countyCode, ...), not a nested address, so the diff result can be applied field by field (the plan's example is PATCH {street, anafVerified: true}); the merged address is re-validated against the type's address schema"
  - "A PATCH field that does not fit the stored type (cui/registrationNumber/vatPayer/anafVerified on a non-company, cnp on a non-individual, foreignTaxId on a non-foreign) is a 400"
  - "Non-found anaf-diff answers {status, changes: [], warnings: []} (no current/proposed); found answers current, proposed (the ten CLIENT_DIFF_FIELDS) and changes"
  - "differs_from_anaf is a response-time warning computed when a found lookup was just obtained (create/PATCH with anafVerified); GET cannot compute it without calling ANAF"
  - "An unverified CUI change clears anaf_verified_at, vat_payer_checked_at, anaf_snapshot and anaf_inactive; vat_payer (owner-supplied) is left alone"
  - "ANAF is asked through lookupAnaf/verifyAgainstAnaf, which refuse anything but a ro_company with a CUI, so an individual's or foreign client's identifier cannot reach the port from this module"
  - "Archive and restore are idempotent (200, no second audit row when already in the requested state)"

patterns-established:
  - "clients.clientType is typed as the union 'ro_company' | 'individual' | 'foreign' in the schema"
  - "Search escapes backslash, percent and underscore and uses ILIKE ... ESCAPE '\\'; a bare number (optionally RO-prefixed) also matches as a CUI prefix"

requirements-completed: [BASE-03]  # copied verbatim from the plan frontmatter; the orchestrator decides when it reads Complete

coverage:
  - id: D1
    description: "Owner can create, read, list, search, edit, archive and restore clients of three types (Romanian company with CUI, individual with optional CNP, foreign) with structured addresses"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#creating the three types"
        status: pass
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#PATCH, archive and restore"
        status: pass
    human_judgment: false
  - id: D2
    description: "County/sector and type rules are enforced by the API (400) and by the database CHECK constraints when the API is bypassed"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#rejections"
        status: pass
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#database CHECK backstop (T-1-36)"
        status: pass
    human_judgment: false
  - id: D3
    description: "CNP is stored only as AES-256-GCM ciphertext bound to the client id; the response, audit payload and log output never carry it"
    requirement: BASE-03
    verification:
      - kind: unit
        ref: "apps/api/test/field-encryption.test.ts"
        status: pass
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#never writes the CNP to the audit payload or the log output"
        status: pass
    human_judgment: false
  - id: D4
    description: "A found ANAF lookup marks the client verified (timestamps, raw snapshot) while the stored values stay the owner's; a not_found/unavailable lookup still saves with not_verified_at_anaf; individuals and foreign clients never reach ANAF"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/clients-manual.test.ts"
        status: pass
    human_judgment: false
  - id: D5
    description: "anaf-diff returns current/proposed/changes and writes nothing (row, updated_at and audit count identical after three calls); the owner applies chosen fields through a field-scoped PATCH"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/clients-anaf-diff.test.ts#writes nothing: three calls leave the row (updated_at included) and the audit trail identical"
        status: pass
      - kind: integration
        ref: "apps/api/test/clients-anaf-diff.test.ts#applying a chosen field through PATCH changes only that field and advances the verification"
        status: pass
    human_judgment: false
  - id: D6
    description: "Duplicate CUI returns 409 with existingClientId (archived or not) and leaves one row; two simultaneous creates give one 201, one 409, one row, one audit row; uniqueness is per company; concurrent PATCHes of different fields are both applied"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/clients-concurrency.test.ts"
        status: pass
    human_judgment: false
  - id: D7
    description: "Search treats %, _ and backslash as literal characters; another company's client ids return 404 on read, patch, archive, restore and diff"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#listing and search"
        status: pass
      - kind: integration
        ref: "apps/api/test/clients-crud.test.ts#another company"
        status: pass
    human_judgment: false
  - id: D8
    description: "The client form flow in the app (ANAF proposal shown, owner confirms fields) behaves as the owner expects"
    verification: []
    human_judgment: true
    rationale: "No UI exists in this plan; the API contract is tested but the owner-facing confirm flow is judged when the mobile client is built"

# Metrics
duration: about 50 min active (wall clock spans a pause between sessions)
completed: 2026-12-18
status: complete
plan_head_before: 159af49bc123215f5a18c4c5611db4a255975c9765d461edfb315e77806cf5bd
plan_head_after: d6f72bb2ff91f88f78dba2f8e0ea38c663696ff4e86ad3db50a62d5488c60a3f
commits: 6
---

# Phase 1 Plan 08: Clients Summary

**Three client types (Romanian company, individual, foreign) in one CHECK-guarded table with AES-256-GCM-encrypted CNP, ANAF-verified save that falls back to a manual save with a not-verified warning, a read-only anaf-diff, and CUI uniqueness that holds under concurrent creates.**

## Performance

- **Duration:** about 50 min of active work (the wall clock spans a pause requested by the owner)
- **Started:** 2026-12-17T19:49:00Z (approximate)
- **Completed:** 2026-12-18
- **Tasks:** 3 of 3 (all `tdd="true"`)
- **Files modified:** 18 (17 created, 1 modified besides the migration snapshot and journal; measured against the plan base)

## Accomplishments

- **Clients table (T-1-36):** migration 0007 holds eleven CHECKs that mirror the Zod rules (type, CUI digits for companies only, CNP on individuals only, foreign never `RO`, county only for `RO` and required there, sector exactly for county `B`, foreign tax id on foreign only) and a partial unique index on `(company_id, cui)` that includes archived rows. A test inserts invalid rows directly and expects `23514`.
- **Field encryption (T-1-32):** `encryptField`/`decryptField` use `node:crypto` AES-256-GCM, random 12-byte IV, 16-byte tag, the AAD `client:<id>:cnp` and a `v1:` prefix; tamper, wrong AAD, wrong key, unknown version and short payloads all throw. The CNP is decrypted in memory only to build `cnpMasked` (nine asterisks plus the last four digits); the row, audit payload, log lines and responses are checked for the plaintext.
- **CRUD and search (T-1-33, T-1-35):** every query filters by `ctx.companyId` (second-tenant 404 on get, patch, archive, restore, diff); search escapes `\`, `%`, `_` with an explicit `ESCAPE`, matches names as fragments and a bare number as a CUI prefix, limit 50 ordered by name; archived clients are hidden unless `includeArchived=true`; no DELETE route.
- **ANAF-assisted save (D-01, D-03):** `anafVerified: true` on a Romanian company triggers `lookupAnaf` before any transaction opens (a test proves no transaction is open during the call). Only a `found` result sets `anaf_verified_at`, `vat_payer_checked_at`, the raw snapshot and `anaf_inactive`; the stored name and address stay the body's, with `differs_from_anaf` when they differ from the proposal. `not_found`/`invalid_input`/`unavailable` still save the client with `not_verified_at_anaf`.
- **Diff-and-confirm (D-02, T-1-34):** `POST /v1/clients/:id/anaf-diff` has no transaction, no audit and no UPDATE; the row (including `updated_at`) and the audit count are byte-identical after three calls. `PATCH {street, anafVerified: true}` changes only `street` plus the verification columns. A CUI change without verification clears them.
- **Idempotency and concurrency:** a taken CUI answers 409 with `{existingClientId, existingArchived}` (the follow-up SELECT runs after the aborted transaction); the audit insert is in the same transaction as the client insert so a losing request leaves no audit row; two `Promise.all` creates produce one 201, one 409, one row; concurrent PATCHes of different fields are both applied (row lock plus present-fields-only UPDATE).
- Wave gate: `pnpm -r test` (fiscal 74, contracts 36, api 276 passed and 1 skipped), `pnpm -r typecheck` and `pnpm lint` exit 0; `route-auth` covers every new route with no change.

## Task Commits

1. **Task 1: Clients table, field encryption, manual CRUD** - schema/migration `93662be` (chore), RED `3a196ed` (test), GREEN `8ef258e` (feat)
2. **Task 2: ANAF-verified save and diff-and-confirm** - RED `752bbe3` (test), GREEN `f17a193` (feat)
3. **Task 3: Duplicate-CUI idempotency and concurrent-create safety** - `d6f72bb` (test, no service change needed)

**Plan metadata:** the `docs(01-08): complete clients plan` commit adding this SUMMARY.

## Files Created/Modified

See `key-files` in the frontmatter. `app.ts`, `config.ts`, `package.json`, the shared error handler and the ANAF module were not touched.

## Decisions Made

See `key-decisions` in the frontmatter.

## TDD Gate Compliance

`workflow.tdd_mode` is not enabled in `.planning/config.json`, so `gsd_run check tdd-red-evidence` was not run; the cycle was followed by hand.

- **Task 1 RED (`3a196ed`):** the table existed from `93662be` (committed first so the RED is not a missing-relation fault, as in 01-06) and the encryption module was a throwing stub. 45 tests failed (`not implemented` and `404` instead of `201/200/400`), 7 passed: the database CHECK backstop and the "stub throws" cases, which assert behavior that holds by construction at RED. Semantic assessment: the target tests executed and failed on the planned behavior, not on an import or fixture fault. **GREEN (`8ef258e`):** 52 passed.
- **Task 2 RED (`752bbe3`):** 19 of 24 failed on assertions (the contract rejected `anafVerified`, the diff route returned 404); 5 passed because the strict contract already rejected `anafVerified` on individual/foreign. **GREEN (`f17a193`):** 67 passed across the three clients files.
- **Task 3 (`d6f72bb`): unexpected green, investigated.** The 8 concurrency tests passed on first run except two failures in my own audit-count assertion (audit rows accumulate across tests because the table is immutable; fixed by comparing the count before and after the race). The behavior they cover was built into Tasks 1-2 by design (partial unique index as arbiter, audit in the creating transaction, 409 lookup after rollback, row-locked present-fields-only PATCH), and the plan says to touch `service.ts` only if a case fails. So Task 3 has a single `test(...)` commit and no `feat(...)` commit; this is the only gate gap. The race test is non-vacuous: without the index there would be two 201s.
- No REFACTOR commit.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] A foreign-type field on PATCH is rejected, and anaf-diff/verify refuse non-companies in code**
- **Found during:** Task 1/2 design
- **Issue:** the plan says anafVerified is for Romanian companies only and the CNP only for individuals, but PATCH is flat, so a body could carry any field for any type.
- **Fix:** `PATCH_KEYS` per type (400 for a field that does not fit), `lookupAnaf` throws for anything but a `ro_company` with a CUI, and the type check runs before the call.
- **Files modified:** `apps/api/src/modules/clients/service.ts`, `apps/api/src/modules/clients/anaf-verify.ts`
- **Committed in:** `8ef258e`, `f17a193`

**2. [Rule 1 - Bug] `anaf_not_applicable` is reported under `issues`, not `details`**
- **Found during:** Task 2
- **Issue:** the plan asks for `details.reason 'anaf_not_applicable'`, but the shared error handler (`app.ts`) maps a `validation_error`'s details to `issues`. Changing the handler would alter every 400.
- **Fix:** the 400 carries `issues: [{path: ['clientType'], message, reason: 'anaf_not_applicable'}]`; the test asserts it there. Existing `ErrorCode` values only.
- **Files modified:** `apps/api/src/modules/clients/service.ts`, `apps/api/test/clients-anaf-diff.test.ts`
- **Committed in:** `f17a193`

**3. [Rule 3 - Blocking] Test-only fixes**
- Time-travelling the injected clock by days expired the test JWT (401); the anaf-diff test now moves it by five minutes. `prefer-const` lint on a test helper variable was restructured. The jsonb audit assertion matches `"hasCnp": true` (Postgres jsonb text has a space).
- **Files modified:** `apps/api/test/clients-anaf-diff.test.ts`, `apps/api/test/clients-manual.test.ts`, `apps/api/test/clients-crud.test.ts`
- **Committed in:** `8ef258e`, `f17a193`

### Additions outside `files_modified`

`apps/api/test/helpers/clients.ts` (shared request wrappers and the proposal-to-body helper), `apps/api/src/modules/clients/anaf-verify.ts` is in the plan; `apps/api/test/helpers/clients.ts` is not. No package, config or shared file was touched.

---

**Total deviations:** 3 auto-fixed (1 missing critical, 1 bug, 1 blocking test fix), plus one test helper outside the file list
**Impact on plan:** none on scope; behavior matches the must_haves truths.

## Issues Encountered

- The embedded test Postgres used `TEST_PG_PORT=54381` to avoid colliding with other worktrees; no orphaned `postgres` process remained after the final run.
- The work was paused once by the orchestrator between Task 2 RED and Task 2 GREEN and resumed from the committed state; nothing was lost.
- Git prints LF-to-CRLF warnings (autocrlf) on this Windows machine; stored content is unaffected.
- The ANAF fixture company's `postalCode` is null (ANAF returned a five-digit value), so a proposal never fills the postal code; the owner enters it.

## User Setup Required

None - no external service configuration required. `DATA_ENCRYPTION_KEY` already exists in the config; back it up separately from the database dump, since losing it makes stored CNPs unrecoverable.

## Known Stubs

None. The throwing `encryptField`/`decryptField` stubs existed only in the RED commit `3a196ed`.

## Threat Flags

None beyond the planned surface. T-1-32 (AES-256-GCM with per-row AAD, key only in env, pino redaction of `body.cnp`, audit payload carries `hasCnp` only, tests check row, payload, logs, response), T-1-33 (company filter on every query, second-tenant 404 tests), T-1-34 (diff has no write path, PATCH writes present fields only, verification only from a server-side found result), T-1-35 (parameterised queries, literal wildcards), T-1-36 (DB CHECKs, direct-insert tests) are mitigated and tested. T-1-SC: no new package.

## Next Phase Readiness

- Phase 2 can snapshot a client by value from `GET /v1/clients/:id`; the CNP can be decrypted server-side with `decryptField(config.dataEncryptionKey, row.cnpEncrypted, cnpAad(row.id))` if an invoice ever needs it.
- Phase 4 maps the three types as described in ADR 0003; verify the CIUS-RO rules for individual and foreign buyers at the start of Phase 4.
- Open for the end of the phase: run `ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live` once on a networked machine (carried from 01-07).
- The migration journal now ends at 0007; the next migration number is 0008.

## Self-Check: PASSED

- All created files exist on disk (clients schema, 0007 migration and snapshot, field-encryption, clients service/repo/view/anaf-verify, contracts/clients, five test files plus the helper, ADR 0003) and `routes.ts` is modified.
- Commits `93662be`, `3a196ed`, `8ef258e`, `752bbe3`, `f17a193`, `d6f72bb` are ancestors of HEAD; `git rev-list --count` from the plan base `159af49` gives 6.
- Acceptance criteria re-run: `grep -c "aes-256-gcm" field-encryption.ts` = 1, `grep -c diffClient service.ts` = 3, `grep -c getAnafLookup anaf-verify.ts` = 3, `grep -c encryptField service.ts` = 3; field-encryption, clients-crud, clients-manual, clients-anaf-diff and clients-concurrency all pass.
- Wave gate: `pnpm -r test`, `pnpm -r typecheck`, `pnpm lint` exit 0; no embedded Postgres started by this agent is still running.

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-18*
