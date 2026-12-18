---
phase: "1"
slug: "foundation-master-data"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: validated
nyquist_compliant: true
wave_0_complete: true
created: "2026-12-15"
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 5.1.2 (all packages); API integration tests run against a real PostgreSQL 18.7 from `embedded-postgres@18.7.0-beta.19`, or `TEST_DATABASE_URL` when set |
| **Config file** | none yet — Wave 0 (plan 01-02 Task 1) creates `packages/fiscal/vitest.config.ts`, `packages/contracts/vitest.config.ts`, `apps/api/vitest.config.ts` and `apps/api/test/global-setup.ts` |
| **Quick run command** | `pnpm --filter @bh/fiscal test` plus the task's own filtered command, e.g. `pnpm --filter @bh/api test services` |
| **Full suite command** | `pnpm -r test && pnpm -r typecheck && pnpm lint` |
| **Estimated runtime** | ~5 s for `@bh/fiscal`; ~15-40 s per filtered API command (embedded Postgres start + template migrate); ~120 s for the full suite (wave gates only); the Docker compose smoke takes minutes and runs as task work, never as a task's feedback command |

---

## Sampling Rate

- **After every task commit:** Run the task's `<automated>` command (a filtered vitest run plus `pnpm -r typecheck`, sometimes `pnpm lint`; 1-09-03 runs the live apply plus the api typecheck instead; no task command runs `pnpm -r test` or the Docker smoke, and none starts more than one embedded Postgres)
- **After every plan wave:** Run `pnpm -r test && pnpm -r typecheck && pnpm lint` (each plan's `<verification>` block names it as the wave gate); in wave 7 the gate is prefixed with a second `pnpm --filter @bh/api db:migrate-live`, carries migrations.test.ts, and is [BLOCKING] for task 1-09-03; in wave 8 the compose smoke is re-run only if a deploy file is newer than `deploy/smoke-result.log`
- **Before `/gsd-verify-work`:** Full suite must be green, `pnpm --filter @bh/api db:migrate-live` must report applied = journal, and the D-11/D-12 compose smoke must have printed SMOKE OK together with ENCRYPTED OK, TAMPER REJECTED and RESTORE OK (or be listed as an open manual check)
- **Max feedback latency:** ~40 seconds per task command

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 1-01-01 | 01 | 1 | BASE-02..05 | T-1-SC, T-1-01 | Only owner-approved, exactly pinned packages from CLAUDE.md are installed; the gpg backup-encryption tool used by 01-10 is owner-approved | manual (blocking-human) | — (checkpoint) | n/a | ✅ done (owner) |
| 1-01-02 | 01 | 1 | BASE-02..05 | T-1-SC, T-1-01 | ibantools / embedded-postgres installed only if approved; otherwise documented fallbacks | manual (blocking-human) | — (checkpoint) | n/a | ✅ done (owner) |
| 1-02-01 | 02 | 2 | BASE-02 | T-1-06, T-1-10 | Secrets never defaulted; body limit; fresh database migrates; /health and /ready work end to end | tracer (integration) | `pnpm --filter @bh/fiscal test dates && pnpm --filter @bh/contracts test health && pnpm --filter @bh/api test tracer && pnpm --filter @bh/api smoke && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-03-01 | 03 | 3 | BASE-02 | T-1-02, T-1-03, T-1-05, T-1-08 | Login rate-limited, JWT alg/iss/aud pinned, no signup route, uniform invalid_credentials | integration | `pnpm --filter @bh/api test auth-login seed-owner && pnpm -r typecheck` | ✅ | ✅ green |
| 1-03-02 | 03 | 3 | BASE-02 | T-1-04, T-1-07, T-1-09, T-1-11 | Every non-public route returns 401 without a token; company_id invariant; logs redact secrets/CNP | integration | `pnpm --filter @bh/api test route-auth schema-invariants log-redaction && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-04-01 | 04 | 3 | BASE-02..05 | T-1-12, T-1-14 | Money only as decimal strings with ROUND_HALF_UP; one canonical diacritic form | unit | `pnpm --filter @bh/fiscal test money ro-text && pnpm --filter @bh/contracts test common && pnpm -r typecheck` | ✅ | ✅ green |
| 1-04-02 | 04 | 3 | BASE-02..05 | T-1-13 | CUI check digit, RO VAT number, CNP format, IBAN mod-97 validated before persistence | unit | `pnpm --filter @bh/fiscal test cui cnp iban && pnpm -r typecheck` | ✅ | ✅ green |
| 1-04-03 | 04 | 3 | BASE-02..05 | T-1-12 | Effective-dated resolvers, D-07 number format, pure client diff | unit | `pnpm --filter @bh/fiscal test vat-resolve number-format client-diff && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-05-01 | 05 | 4 | BASE-02..05 | T-1-17, T-1-18 | audit_events append-only (UPDATE/DELETE/TRUNCATE raise); forbidden keys rejected | integration | `pnpm --filter @bh/api test audit seed-owner schema-invariants && pnpm -r typecheck` | ✅ | ✅ green |
| 1-05-02 | 05 | 4 | BASE-02..05 | T-1-15, T-1-16, T-1-20 | Refresh rotation, reuse revokes family, hashes only, refresh rate limit (D-10) | integration | `pnpm --filter @bh/api test auth && pnpm -r typecheck` | ✅ | ✅ green |
| 1-05-03 | 05 | 4 | BASE-02..05 | T-1-19, T-1-21 | Jobs enqueued only inside the committing transaction | integration | `pnpm --filter @bh/api test jobs && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-06-01 | 06 | 5 | BASE-02 | T-1-24, T-1-25 | Strict body (no fiscalLockDate mass assignment); fiscal code and address validated; audited | integration | `pnpm --filter @bh/api test company-profile && pnpm -r typecheck` | ✅ | ✅ green |
| 1-06-02 | 06 | 5 | BASE-02 | T-1-22, T-1-23 | VAT history at or before fiscal_lock_date cannot change; no invented regime; regime read-back by date | integration | `pnpm --filter @bh/api test vat-periods vat-lock fiscal-rules schema-invariants && pnpm -r typecheck` | ✅ | ✅ green |
| 1-06-03 | 06 | 5 | BASE-02 | T-1-22, T-1-25 | IBAN validated and normalised; one default; archive not delete; cross-tenant 404 | integration | `pnpm --filter @bh/api test bank-accounts company-profile route-auth && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-07-01 | 07 | 5 | BASE-03 | T-1-26 | ANAF data parsed leniently, normalised, length-capped (reject, never truncate) | unit | `pnpm --filter @bh/api test anaf-mapper && pnpm -r typecheck` | ✅ | ✅ green |
| 1-07-02 | 07 | 5 | BASE-03 | T-1-27, T-1-28, T-1-30 | 8 s timeout, 1.1 s throttle, queue cap, https-only, 404 = not_found | unit | `pnpm --filter @bh/api test anaf-lookup && pnpm -r typecheck` | ✅ | ✅ green |
| 1-07-03 | 07 | 5 | BASE-03 | T-1-28, T-1-29 | No outbound call for invalid/13-digit input; route rate limit; lookup writes nothing; live smoke skipped unless opted in | integration | `pnpm --filter @bh/api test anaf-route anaf-live route-auth && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-08-01 | 08 | 6 | BASE-03 | T-1-32, T-1-33, T-1-35, T-1-36 | CNP encrypted (AES-256-GCM, aad-bound) and never returned/logged/audited; DB CHECK backstop; literal-wildcard search | integration | `pnpm --filter @bh/api test field-encryption clients-crud && pnpm -r typecheck` | ✅ | ✅ green |
| 1-08-02 | 08 | 6 | BASE-03 | T-1-34 | anaf-diff writes nothing; verification only from a server-side found result; PATCH writes only sent fields | integration | `pnpm --filter @bh/api test clients-manual clients-anaf-diff && pnpm -r typecheck` | ✅ | ✅ green |
| 1-08-03 | 08 | 6 | BASE-03 | T-1-33 | Duplicate CUI -> 409 with one row; concurrent creates -> one 201 + one 409 | integration (concurrency) | `pnpm --filter @bh/api test clients-concurrency clients-crud && pnpm -r typecheck && pnpm lint` | ✅ | ✅ green |
| 1-09-01 | 09 | 7 | BASE-04 | T-1-39, T-1-40 | Prices exact (no rounding/coercion), category-only VAT, cross-tenant 404 | integration | `pnpm --filter @bh/api test services && pnpm -r typecheck` | ✅ | ✅ green |
| 1-09-02 | 09 | 7 | BASE-05 | T-1-37, T-1-38, T-1-40 | No endpoint writes next_number; seed locked after first allocation; 20-way allocation gap-free with all 20 transactions in flight at once (dedicated pool `createDb(url, { max: 20 })`, 20-party barrier, pg_stat_activity count >= 20 and 20 distinct backend pids; a pool below 20 fails the barrier) | integration (concurrency) | `pnpm --filter @bh/api test series numbering-concurrency && pnpm -r typecheck` | ✅ | ✅ green |
| 1-09-03 | 09 | 7 | BASE-04, BASE-05 | T-1-41 | [BLOCKING] schema applied to a live database; no drift between schema files and migrations. The task command starts one embedded Postgres (the live apply) and runs no test suite; the fresh-database migrations test and the second consecutive live apply run in the wave-7 gate, and the task is not done until that gate exits 0 | integration (live DB) | `pnpm --filter @bh/api exec drizzle-kit check && out=$(pnpm --filter @bh/api exec drizzle-kit generate 2>&1) && grep -q "No schema changes" <<<"$out" && pnpm --filter @bh/api db:migrate-live && pnpm --filter @bh/api typecheck` (wave-7 gate, [BLOCKING] for this task: `pnpm --filter @bh/api db:migrate-live && pnpm -r test && pnpm -r typecheck && pnpm lint`, which includes migrations.test.ts) | ✅ | ✅ green |
| 1-10-01 | 10 | 8 | BASE-02..05 | T-1-42, T-1-43, T-1-44, T-1-46, T-1-49, T-1-52 | Required secrets, non-root image, only Caddy publishes ports, owner-only backups encrypted with gpg --symmetric from a passphrase file, restore decrypts, smoke result file with tamper check, README backup-key section; backup.sh refuses a key inside the repository or a missing key before any Docker call (owner decision 2026-12-15) | static + key-guard run | `bash -n deploy/scripts/backup.sh && bash -n deploy/scripts/restore-test.sh && bash -n deploy/scripts/smoke-compose.sh && test "$(grep -c '^[[:space:]]*ports:' deploy/docker-compose.yml)" = "1" && grep -q 'JWT_SECRET:?' deploy/docker-compose.yml && grep -q 'DATA_ENCRYPTION_KEY:?' deploy/docker-compose.yml && grep -q 'POSTGRES_PASSWORD:?' deploy/docker-compose.yml && grep -q 'reverse_proxy api:3000' deploy/Caddyfile && grep -q '^USER node' deploy/Dockerfile && grep -q 'umask 077' deploy/scripts/backup.sh && grep -q -e '--symmetric' deploy/scripts/backup.sh && grep -q -e '--passphrase-file' deploy/scripts/backup.sh && grep -q -e '--decrypt' deploy/scripts/restore-test.sh && grep -q 'smoke-result.log' deploy/scripts/smoke-compose.sh && grep -q 'TAMPER REJECTED' deploy/scripts/smoke-compose.sh && grep -q 'BACKUP_KEY_FILE' deploy/README.md && out=$(BACKUP_KEY_FILE="$PWD/deploy/backups/guard-check.key" bash deploy/scripts/backup.sh 2>&1; echo "exit=$?") && grep -q 'outside the repository' <<<"$out" && grep -q '^exit=1$' <<<"$out" && out=$(BACKUP_KEY_FILE=/nonexistent-bh/absent.key bash deploy/scripts/backup.sh 2>&1; echo "exit=$?") && grep -q 'backup key file missing' <<<"$out" && grep -q '^exit=1$' <<<"$out"` | ✅ | ✅ green |
| 1-10-02 | 10 | 8 | BASE-02..05 | — | Docker Desktop installed by the owner | manual (human-action) | — (checkpoint) | n/a | ✅ done (owner) |
| 1-10-03 | 10 | 8 | BASE-02..05 | T-1-45, T-1-47, T-1-49, T-1-50 | Stack healthy through HTTPS, login via Caddy, backup written only in encrypted form, tampered and wrong-key backups refused, encrypted backup decrypts and restores with matching row counts (D-11, D-12, owner decision 2026-12-15); the multi-minute smoke runs as task work and the feedback check reads its result file | e2e result check (Docker run in the task action) | `grep -q '^SMOKE OK' deploy/smoke-result.log && grep -q '^ENCRYPTED OK' deploy/smoke-result.log && grep -q '^TAMPER REJECTED' deploy/smoke-result.log && grep -q '^RESTORE OK tables=' deploy/smoke-result.log && test -z "$(find deploy -type f \( -name '*.sh' -o -name '*.yml' -o -name 'Dockerfile' -o -name 'Caddyfile' \) -newer deploy/smoke-result.log)"` | ✅ | ✅ green |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

Greenfield repository: no test framework exists. Wave 0 is delivered inside the plans, before any test depends on it:

- [x] Framework install (plan 01-02 Task 1, after the 01-01 legitimacy approval): `vitest@5.1.2` in every package, `embedded-postgres@18.7.0-beta.19` (exact, never `latest`) in `@bh/api`, `allowBuilds` in `pnpm-workspace.yaml`
- [x] `packages/fiscal/vitest.config.ts`, `packages/contracts/vitest.config.ts`, `apps/api/vitest.config.ts` (globalSetup, forks pool, 30 s test / 120 s hook timeouts) — plan 01-02 Task 1
- [x] `apps/api/test/global-setup.ts` (embedded Postgres or `TEST_DATABASE_URL`, migrated `bh_template`) and `apps/api/test/helpers/{db,app}.ts` (`createTestDatabase`, `testConfig`, `buildTestApp`) — plan 01-02 Task 1
- [x] `apps/api/test/helpers/auth.ts` (`seedAndLogin`, `createSecondTenant` for cross-tenant tests) — plan 01-03 Task 1
- [x] `apps/api/test/fixtures/anaf/*.json` (three public companies, 404 and 400 bodies; hand-authored files flagged `"synthetic": true`) — plan 01-07 Task 1
- [x] `apps/api/test/helpers/fake-anaf.ts` (`createFakeAnafLookup`) — plan 01-07 Task 3, used by 01-08
- [x] Every `tdd="true"` task writes its own test file first (RED) from its `<behavior>` block, so no task's `<automated>` command points at a file that a later task creates

No `MISSING — Wave 0` placeholders are used: each task's test file is created in the same task.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Package legitimacy approval of the pinned stack and of ibantools / embedded-postgres | BASE-02..05 (foundation) | Supply-chain gate is `blocking-human` and never auto-approvable | Plan 01-01 Tasks 1-2: owner checks each name on npmjs.com and answers approve/reject |
| D-11 compose stack with the owner's real secrets, `/health` through Caddy in a browser; real backup key created and stored | BASE-02..05 (foundation) | Needs Docker Desktop (absent on this machine), a human to trust the local Caddy certificate, and the owner to create the real backup key and put its second copy in the password manager; the scripted smoke (run in task 1-10-03) covers the throwaway stack with a throwaway key | `docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d`, open https://localhost/health, expect `{"status":"ok"}`; create the backup key as deploy/README.md describes, then `bash deploy/scripts/backup.sh && bash deploy/scripts/restore-test.sh`, expect `RESTORE OK tables=` and only `.dump.gpg` files in deploy/backups |
| D-12 encrypted backup + decrypting tested restore (only if the owner answered "skip docker" at 1-10-02) | BASE-02..05 (foundation) | No pg_dump/pg_restore without Docker | Create the backup key as deploy/README.md describes, then `bash deploy/scripts/backup.sh && bash deploy/scripts/restore-test.sh`, expect `RESTORE OK tables=` and only `.dump.gpg` files in deploy/backups |
| Live ANAF lookup smoke | BASE-03 | Depends on internet access and ANAF availability; fixtures cover CI | `ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live` passes for CUI 14399840 |
| Spec-less edge probe items left unclassified: BASE-02 and BASE-05 | BASE-02, BASE-05 | The edge probe could not classify them; the plans cover the known boundaries (dates, lock date, seed 0/42, rollback, concurrency) but no probe-derived edge list exists | At `/gsd-verify-work`, review the effective-dating and numbering edge cases listed in plans 01-06 and 01-09 and confirm nothing is missing |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (the three checkpoint tasks are manual by design)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify (longest gap: the two 01-01 checkpoints)
- [x] Wave 0 covers all MISSING references (none used)
- [x] No watch-mode flags (`vitest run` everywhere)
- [x] Feedback latency < 40 s per task command (no task command runs the full suite or the Docker smoke, and none starts more than one embedded Postgres: 1-09-03's fresh-database migrations test and second live apply moved to the [BLOCKING] wave-7 gate; the bound is structural, the filtered timings are still estimates and get confirmed during execution)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** approved 2026-12-18 — full suite green after wave 8 (fiscal 74, contracts 36, api 347 + 1 opt-in skip), static deploy check and compose smoke re-run on main (SMOKE OK, ENCRYPTED OK, TAMPER REJECTED, RESTORE OK tables=12). Owner checkpoints: package approval (01-01), Docker ready (01-10-02). The live ANAF smoke and the real-key D-11 check stay manual-only.

## Validation Audit 2026-12-18

| Metric | Count |
|---|---|
| Gaps found | 0 |
| Resolved | 0 |
| Escalated | 0 |
