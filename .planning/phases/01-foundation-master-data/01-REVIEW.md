---
phase: 01-foundation-master-data
reviewed: 2026-12-18T00:00:00Z
depth: standard
files_reviewed: 161
files_reviewed_list:
  - .dockerignore
  - .env.example
  - .gitignore
  - .nvmrc
  - apps/api/drizzle.config.ts
  - apps/api/drizzle/0000_identity.sql
  - apps/api/drizzle/0001_audit_events.sql
  - apps/api/drizzle/0002_audit_immutable.sql
  - apps/api/drizzle/0003_refresh_tokens.sql
  - apps/api/drizzle/0004_vat_periods_fiscal_rules.sql
  - apps/api/drizzle/0005_seed_fiscal_rules.sql
  - apps/api/drizzle/0006_company_bank_accounts.sql
  - apps/api/drizzle/0007_clients.sql
  - apps/api/drizzle/0008_services.sql
  - apps/api/drizzle/0009_numbering_series.sql
  - apps/api/package.json
  - apps/api/scripts/capture-anaf-fixtures.ts
  - apps/api/scripts/migrate-live.ts
  - apps/api/src/app.ts
  - apps/api/src/cli/seed-owner.ts
  - apps/api/src/cli/smoke.ts
  - apps/api/src/config.ts
  - apps/api/src/db/client.ts
  - apps/api/src/db/migrate.ts
  - apps/api/src/db/schema/audit.ts
  - apps/api/src/db/schema/catalog.ts
  - apps/api/src/db/schema/clients.ts
  - apps/api/src/db/schema/company.ts
  - apps/api/src/db/schema/fiscal-rules.ts
  - apps/api/src/db/schema/identity.ts
  - apps/api/src/db/schema/numbering.ts
  - apps/api/src/main.ts
  - apps/api/src/modules/anaf/cache.ts
  - apps/api/src/modules/anaf/deps.ts
  - apps/api/src/modules/anaf/http-adapter.ts
  - apps/api/src/modules/anaf/index.ts
  - apps/api/src/modules/anaf/mapper.ts
  - apps/api/src/modules/anaf/port.ts
  - apps/api/src/modules/anaf/routes.ts
  - apps/api/src/modules/catalog/routes.ts
  - apps/api/src/modules/catalog/service.ts
  - apps/api/src/modules/clients/anaf-verify.ts
  - apps/api/src/modules/clients/repo.ts
  - apps/api/src/modules/clients/routes.ts
  - apps/api/src/modules/clients/service.ts
  - apps/api/src/modules/clients/view.ts
  - apps/api/src/modules/company/bank-accounts-service.ts
  - apps/api/src/modules/company/profile-service.ts
  - apps/api/src/modules/company/routes.ts
  - apps/api/src/modules/company/vat-periods-service.ts
  - apps/api/src/modules/fiscal-rules/repo.ts
  - apps/api/src/modules/fiscal-rules/routes.ts
  - apps/api/src/modules/identity/routes.ts
  - apps/api/src/modules/numbering/allocate.ts
  - apps/api/src/modules/numbering/routes.ts
  - apps/api/src/modules/numbering/service.ts
  - apps/api/src/platform/audit/record.ts
  - apps/api/src/platform/auth/context.ts
  - apps/api/src/platform/auth/jwt.ts
  - apps/api/src/platform/auth/password.ts
  - apps/api/src/platform/auth/plugin.ts
  - apps/api/src/platform/auth/refresh-tokens.ts
  - apps/api/src/platform/crypto/field-encryption.ts
  - apps/api/src/platform/deps.ts
  - apps/api/src/platform/http/errors.ts
  - apps/api/src/platform/jobs/purge-refresh-tokens.ts
  - apps/api/src/platform/jobs/queues.ts
  - apps/api/src/platform/jobs/runner.ts
  - apps/api/test/anaf-live.test.ts
  - apps/api/test/anaf-lookup.test.ts
  - apps/api/test/anaf-mapper.test.ts
  - apps/api/test/anaf-route.test.ts
  - apps/api/test/audit.test.ts
  - apps/api/test/auth-login.test.ts
  - apps/api/test/auth-refresh.test.ts
  - apps/api/test/bank-accounts.test.ts
  - apps/api/test/clients-anaf-diff.test.ts
  - apps/api/test/clients-concurrency.test.ts
  - apps/api/test/clients-crud.test.ts
  - apps/api/test/clients-manual.test.ts
  - apps/api/test/company-profile.test.ts
  - apps/api/test/field-encryption.test.ts
  - apps/api/test/fiscal-rules.test.ts
  - apps/api/test/fixtures/anaf/bad-request.json
  - apps/api/test/fixtures/anaf/found-14399840-bucuresti.json
  - apps/api/test/fixtures/anaf/found-2816464-bacau.json
  - apps/api/test/fixtures/anaf/found-5022670-cluj.json
  - apps/api/test/fixtures/anaf/not-found-99999999.json
  - apps/api/test/global-setup.ts
  - apps/api/test/helpers/app.ts
  - apps/api/test/helpers/auth.ts
  - apps/api/test/helpers/clients.ts
  - apps/api/test/helpers/db.ts
  - apps/api/test/helpers/fake-anaf.ts
  - apps/api/test/jobs.test.ts
  - apps/api/test/log-redaction.test.ts
  - apps/api/test/migrations.test.ts
  - apps/api/test/numbering-concurrency.test.ts
  - apps/api/test/route-auth.test.ts
  - apps/api/test/schema-invariants.test.ts
  - apps/api/test/seed-owner.test.ts
  - apps/api/test/series.test.ts
  - apps/api/test/services.test.ts
  - apps/api/test/tracer.test.ts
  - apps/api/test/vat-lock.test.ts
  - apps/api/test/vat-periods.test.ts
  - apps/api/tsconfig.json
  - apps/api/vitest.config.ts
  - deploy/.env.example
  - deploy/.gitattributes
  - deploy/Caddyfile
  - deploy/Dockerfile
  - deploy/README.md
  - deploy/docker-compose.yml
  - deploy/scripts/backup.sh
  - deploy/scripts/restore-test.sh
  - deploy/scripts/smoke-compose.sh
  - docs/adr/0001-effective-dating.md
  - docs/adr/0002-numbering.md
  - docs/adr/0003-client-types.md
  - docs/adr/0004-transactional-outbox.md
  - eslint.config.mjs
  - package.json
  - packages/contracts/package.json
  - packages/contracts/src/anaf.ts
  - packages/contracts/src/auth.ts
  - packages/contracts/src/catalog.ts
  - packages/contracts/src/clients.ts
  - packages/contracts/src/common.ts
  - packages/contracts/src/company.ts
  - packages/contracts/src/errors.ts
  - packages/contracts/src/fiscal-rules.ts
  - packages/contracts/src/health.ts
  - packages/contracts/src/numbering.ts
  - packages/contracts/test/common.test.ts
  - packages/contracts/test/health.test.ts
  - packages/contracts/tsconfig.json
  - packages/contracts/vitest.config.ts
  - packages/fiscal/package.json
  - packages/fiscal/src/client-diff.ts
  - packages/fiscal/src/cnp.ts
  - packages/fiscal/src/cui.ts
  - packages/fiscal/src/dates.ts
  - packages/fiscal/src/iban.ts
  - packages/fiscal/src/money.ts
  - packages/fiscal/src/number-format.ts
  - packages/fiscal/src/ro-text.ts
  - packages/fiscal/src/vat-resolve.ts
  - packages/fiscal/test/client-diff.test.ts
  - packages/fiscal/test/cnp.test.ts
  - packages/fiscal/test/cui.test.ts
  - packages/fiscal/test/dates.test.ts
  - packages/fiscal/test/iban.test.ts
  - packages/fiscal/test/money.test.ts
  - packages/fiscal/test/number-format.test.ts
  - packages/fiscal/test/ro-text.test.ts
  - packages/fiscal/test/vat-resolve.test.ts
  - packages/fiscal/tsconfig.json
  - packages/fiscal/vitest.config.ts
  - pnpm-workspace.yaml
  - tsconfig.base.json
findings:
  critical: 0
  warning: 7
  info: 10
  total: 17
  necessity: 1
status: issues_found
---

# Phase 1: Code Review Report

**Reviewed:** 2026-12-18
**Depth:** standard
**Files Reviewed:** 161
**Status:** issues_found

## Summary

All 161 files were in scope. I read every non-test source file in full (API modules, platform, DB schema and
migrations, contracts, fiscal package, deploy stack and scripts). I read the shared test helpers, global
setup and the concurrency, route-auth and log-redaction tests. I skimmed the remaining test files and
fixtures for reliability problems rather than line-by-line. I did not run the test suite: `apps/api` has no
per-package `node_modules` in this checkout, so `vitest` could not be resolved. The test files are not
exercised by this review.

The core fiscal paths are sound. The numbering counter is a single `UPDATE ... RETURNING` on the caller's
transaction. The CUI check digit, IBAN, money rounding, effective-dating resolvers and the CNP encryption
(AES-GCM with per-row AAD) are correct. Authentication, refresh rotation and the fiscal-lock guard behave as
documented. I found no blocker. The defects below are mostly API-edge, operability and data-fidelity issues.

The security audit (01-SECURITY.md) was not duplicated. WR-04 and IN-07 touch data handling only where it
affects correctness or compliance of stored and logged data.

## Warnings

### WR-01: CORS plugin allows only GET/HEAD/POST, so PUT/PATCH/DELETE fail from a browser origin

**File:** `apps/api/src/app.ts:75`
**Issue:** `@fastify/cors` 11.4.3 defaults `methods` to `GET,HEAD,POST` (`node_modules/.pnpm/@fastify+cors@11.4.3/.../index.js:11`).
The app registers it with only `origin`. Once `CORS_ORIGINS` is set for the planned web client, every
preflight for `PUT /v1/company`, `PATCH /v1/clients/:id`, `PATCH /v1/services/:id` and
`DELETE /v1/company/vat-periods/:id` is answered with `Access-Control-Allow-Methods: GET, HEAD, POST`, and the
browser blocks the call. The native app is unaffected, so tests that use `inject` never see it.
**Fix:**
```ts
await app.register(cors, {
  origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
  methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
});
```
Add a test that sends an `OPTIONS` preflight with `Access-Control-Request-Method: PATCH` from an allowed origin.

### WR-02: Client list is silently capped at 50 rows with no pagination or truncation signal

**File:** `apps/api/src/modules/clients/repo.ts:9,64`
**Issue:** `searchClients` always applies `.limit(SEARCH_LIMIT)` (50). `GET /v1/clients` returns `{ items }` with no
`nextCursor`, `total` or `truncated` flag and accepts no `offset`. A PFA with more than 50 active clients
cannot see or select clients 51 onward except by guessing a search term. This is silent data loss in the
list view, and it affects invoice-client selection in Phase 2.
**Fix:** Add `limit` and `offset` (or a keyset cursor) to `ClientListQuery`, and return `total` or
`hasMore`. At minimum, return `truncated: rows.length === SEARCH_LIMIT`.

### WR-03: `normalizeRoText` collapses all whitespace, so multi-line text loses its line breaks

**File:** `apps/api/src/modules/catalog/service.ts:64-68,103,147`; `packages/fiscal/src/ro-text.ts:15`
**Issue:** `optionalText` runs `normalizeRoText`, which does `.replace(/\s+/g, ' ')`. The contract allows
service descriptions up to 1000 characters (`catalog.ts:12`), and the field is meant to appear on invoice
lines. Any newline the owner enters (a bulleted description, say) is flattened into one line on save. The
same function is used for `addressDetails` and `registrationNumber`, where flattening is harmless. The
description is where it hurts, and the result is not visible until the invoice renders.
**Fix:** Use a separate normaliser for free-text fields that applies NFC and the cedilla fix and trims, but
only collapses horizontal whitespace:
```ts
export const normalizeRoMultiline = (v: string) =>
  v.normalize('NFC').replace(/[\u015E\u015F\u0162\u0163]/g, (c) => CEDILLA_TO_COMMA_BELOW[c] ?? c)
   .replace(/[^\S\r\n]+/g, ' ').replace(/\s*\r?\n\s*/g, '\n').trim();
```
Use it for `services.description`. Alternatively, document that descriptions are single-line and reject
newlines in the contract.

### WR-04: The unhandled-error logger emits Drizzle `params`, which can include plaintext identifiers

**File:** `apps/api/src/app.ts:107` (with `REDACT_PATHS` at lines 41-50)
**Issue:** `req.log.error({ err }, 'unhandled error')` serialises the error. In drizzle-orm 0.45.4 a failed
query is a `DrizzleQueryError` whose message is `Failed query: <sql>\nparams: <values>` and which carries
`query` and `params` properties (`drizzle-orm/errors.js:9-16`). The redact list covers only `password`,
`refreshToken`, `accessToken` and `cnp` keys. It cannot mask values inside the message string. A transient
DB error on `PUT /v1/company` (CNP-format `fiscal_code` stored in clear), on a client insert (name, email,
phone, address) or on login (email) writes those values to the logs. `log-redaction.test.ts` only probes
pino with a hand-built object and never triggers a DB failure.
**Fix:** Log a sanitised error instead of the raw object:
```ts
req.log.error({ errName: err.name, code: (err as { cause?: { code?: string } }).cause?.code }, 'unhandled error');
```
Alternatively, add a pino `serializers.err` that drops `params` and truncates `message` after the first
newline. Add a test that forces a query failure and asserts the logged output contains no bound value.

### WR-05: Bank-account unique violations are misreported, and concurrent default switches can deadlock

**File:** `apps/api/src/modules/company/bank-accounts-service.ts:100-102,131,144-146`
**Issue:** The table has two unique constraints that can fire on these statements: `(company_id, iban)` and the
partial `one_default_idx`. `createBankAccount` maps any 23505 to "This IBAN is already on file". If two
requests concurrently create default accounts, the loser fails on the default index and is told its IBAN
is a duplicate, which is wrong. `patchBankAccount` maps any 23505 to "Another account is already the default".
Separately, `findAccount` locks only the target row. `clearOtherDefaults` then updates the other default
row without a lock order. Two concurrent `PATCH isDefault:true` calls on different accounts each lock their
own row and then wait on the other's, which gives a Postgres deadlock (40P01) and a 500. This is unlikely
for a single owner but possible from a double-tap or a retrying mobile client.
**Fix:** Branch on `err.cause.constraint` (or the constraint name) to pick the message. For the deadlock, lock
the company row first (`SELECT ... FROM companies WHERE id = $1 FOR UPDATE`, as the VAT-period code already
does) at the start of both transactions so default switching is serialised.

### WR-06: `PATCH /v1/services/:id` accepts an empty body and writes a no-op update plus an audit row

**File:** `packages/contracts/src/catalog.ts:26-35`; `apps/api/src/modules/catalog/service.ts:129-172`
**Issue:** Every other PATCH contract (`PatchClientRequest`, `PatchSeriesRequest`, `PatchVatPeriodRequest`,
`PatchBankAccountRequest`) has `.refine(keys > 0)`. `PatchServiceRequest` does not, so `{}` is a valid
body. It bumps `updated_at` and appends a `service.updated` audit event with identical `before` and `after`.
The audit table is append-only, so the noise is permanent.
**Fix:** Add `.refine((v) => Object.keys(v).length > 0, { message: 'At least one field is required' })` to
`PatchServiceRequest`, matching the other contracts.

### WR-07: Impossible-state guards after one-row-in/one-row-out mapping and a dead `?? '0.00'`

**File:** `apps/api/src/modules/catalog/service.ts:81-83,124-125,173-174,215-216`; `apps/api/src/modules/fiscal-rules/routes.ts:26-27`
**Category:** necessity
**Issue:** `view()` (`catalog/service.ts:45-49`) is a plain `rows.map(...)`, so `view(db, [row], now)` always returns
exactly one element. The four `if (!out) throw ...` branches (a `notFound` and three `new Error('view returned no row')`)
cannot execute. In the fiscal-rules route, `vatRateOn(rows, 'zero' | 'exempt', date)` returns `'0.00'` unconditionally
(`packages/fiscal/src/vat-resolve.ts:37`), so the `?? '0.00'` fallbacks never apply. Neither is on a trust
boundary. The only reason for them is `noUncheckedIndexedAccess` narrowing of `[out]`.
**Fix:** Give `view` a single-row helper that returns `Service` directly, for example
`const toServiceView = async (db, row, now): Promise<Service> => ...`. Drop the `??` fallbacks in the route.
Removal is a scope call for a human, so this is not an urgent fix.

## Info

### IN-01: `PATCH` VAT period to `non_payer` requires an explicit `vatNumber: null`

**File:** `apps/api/src/modules/company/vat-periods-service.ts:170-171`
**Issue:** With `{ "status": "non_payer" }` on a payer period, `checkedRegime('non_payer', before.vatNumber)` still sees the
old number and answers 400 "A non-payer period must not have a VAT number". The caller must also send
`vatNumber: null`. This is defensible, but the contract comment says only that "null clears vatNumber".
**Fix:** Either clear `vatNumber` automatically when the status moves to `non_payer` and no number is supplied, or
state the requirement in the contract and the OpenAPI description.

### IN-02: A CUI with a leading zero can never be verified at ANAF

**File:** `apps/api/src/modules/anaf/http-adapter.ts:69,116`
**Issue:** The request sends `Number(cui)`, so leading zeros are lost. The response echo check compares `String(value).trim() === cui`
against the stored zero-padded form. For a stored CUI such as `0123456` the echo never matches and the result is
`unavailable/invalid_response`, so the client can never get `anaf_verified_at`. Leading-zero CUIs are rare, but the
validators (`normalizeCui`, DB regex) accept them.
**Fix:** Compare numerically (`Number(value) === Number(cui)`), or normalise by stripping leading zeros on both sides of the echo check.

### IN-03: Integer overflow on allocation when a series is seeded at the maximum

**File:** `packages/contracts/src/numbering.ts:17`; `apps/api/src/modules/numbering/allocate.ts:24-28`
**Issue:** `lastIssuedNumber` may be 2147483646, which seeds `next_number = 2147483647`. The first
`next_number + 1` then raises Postgres 22003 (integer out of range), which becomes a 500 inside the invoice
transaction. The comment claims the bound "keeps next_number inside a 32-bit integer", but only the seed is
bounded and not the post-increment.
**Fix:** Cap `lastIssuedNumber` at 2147483000 or similar (a real SmartBill series never gets near it). Alternatively, map 22003 in
`allocateNumber` to a clear 409 (`series_exhausted`).

### IN-04: Test database uses `--locale=C`, production Postgres uses the image default

**File:** `apps/api/test/global-setup.ts:41`; `apps/api/src/modules/clients/repo.ts:54`
**Issue:** Client name search uses `ilike`. Under `C` locale (tests) non-ASCII case folding does not happen, so
`ș` and `Ș` do not match. In the Docker `postgres:18` image (en_US.utf8) they do. Services avoid this with an
app-computed `name_key`, but client search does not, and the test can neither prove nor disprove the
production behaviour.
**Fix:** Run one search test against a UTF-8 locale database, or lower-case with `roNameKey` on both sides (a `name_key` column as for services).

### IN-05: Framework 4xx errors are all reported with code `validation_error`

**File:** `apps/api/src/app.ts:101-106`
**Issue:** Any non-AppError 4xx other than 401 and 429 is labelled `validation_error`: 413 (body too large),
415 (unsupported media type), 404 from the framework and so on. Clients that switch on `error` will treat a 413 as a
form-field problem.
**Fix:** Add codes for these cases (`payload_too_large`, `unsupported_media_type`), or map via a small status-to-code table.

### IN-06: `differs_from_anaf` compares names case-sensitively against ANAF's upper-case names

**File:** `packages/fiscal/src/client-diff.ts:26-33`
**Issue:** ANAF returns names in upper case (the fixtures show `DANTE INTERNATIONAL SA`). The owner will normally
type `Dante International SA`. Comparison is exact after NFC and cedilla normalisation, so such a client carries
`differs_from_anaf` permanently, and the warning stops carrying information.
**Fix:** Compare `name` with `roNameKey` (case-folded) while still reporting the original values in the change.

### IN-07: Individual clients' name, email, phone and address go into the append-only audit table

**File:** `apps/api/src/modules/clients/service.ts:169-196`
**Issue:** The CNP is deliberately excluded from the audit payload, but name, email, phone and full address of
natural-person clients are copied into `audit_events`, which the trigger in `0002_audit_immutable.sql` makes
impossible to edit or delete. A GDPR erasure request (outside the legally required retention of invoices)
cannot be honoured for this copy.
**Fix:** For `clientType: 'individual'`, audit only the changed field names (or ids), not the values. Alternatively, record the decision in an ADR.

### IN-08: Bearer scheme match is case-sensitive

**File:** `apps/api/src/platform/auth/plugin.ts:24`
**Issue:** `header.startsWith('Bearer ')` rejects `bearer <token>`, although HTTP auth scheme names are
case-insensitive (RFC 9110 11.1). Some HTTP clients lower-case the scheme.
**Fix:** `/^Bearer\s+(.+)$/i.exec(header)`.

### IN-09: `HOST` defaults to `0.0.0.0`

**File:** `apps/api/src/config.ts:27`
**Issue:** A developer who runs `pnpm dev` without setting `HOST` exposes the API, including login, on every
network interface (LAN, public Wi-Fi). Compose sets the host explicitly, so the permissive default has no production purpose.
**Fix:** Default to `127.0.0.1`. Keep `HOST: 0.0.0.0` in `deploy/docker-compose.yml`, where it is already set.

### IN-10: `vat_rates` has no row before 2025-01-01

**File:** `apps/api/drizzle/0005_seed_fiscal_rules.sql:3-7`
**Issue:** The seed starts at `2025-01-01`. `vatRateOn` returns `null` for any earlier date (the contract
documents "null before the first dated row"). The 19% and 9% rates were already in force before 2025. Phase 2
will need a rate for an invoice dated before 2025 (a correction or credit note on an older SmartBill invoice,
for example), and will get `null`.
**Fix:** Seed the earlier effective rows from the first date the project needs to support, or document that documents dated before 2025-01-01 cannot be issued.

---

_Reviewed: 2026-12-18_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
