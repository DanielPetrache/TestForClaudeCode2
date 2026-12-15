# Phase 1: Foundation & Master Data - Pattern Map

**Mapped:** 2026-12-15
**Files analyzed:** ~45 (grouped by role below)
**Analogs found:** 0 in-repo / all files (greenfield: only README.md, .planning/, .claude/ are tracked; no application source exists)

Because no in-repo analog exists, every assignment points to a section of 01-RESEARCH.md (which was verified by execution in a scratch workspace on 2026-12-15). All paths are relative to the repo root. Paths named below are the files to create.

## File Classification

| New File | Role | Data Flow | Reference (no in-repo analog) | Match |
|----------|------|-----------|-------------------------------|-------|
| `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.mjs`, `.nvmrc`, `.env.example` | config | n/a | RESEARCH "Installation", "pnpm 12 gotcha", "Recommended Project Structure" | none |
| `apps/api/src/app.ts` (buildApp) | config/bootstrap | request-response | RESEARCH "Fastify + Zod provider wiring" | none |
| `apps/api/src/main.ts` | bootstrap | request-response + event-driven | RESEARCH Pattern 3 (startup/shutdown order) | none |
| `apps/api/src/config.ts` | config | transform | RESEARCH Security (Zod env, JWT_SECRET >= 32 bytes, DATA_ENCRYPTION_KEY) | none |
| `apps/api/src/db/schema/*.ts`, `db/client.ts`, `db/migrate.ts`, `drizzle.config.ts`, `drizzle/*.sql` | model/migration | CRUD | RESEARCH "Data Model", Patterns 1, 2, 5 | none |
| `apps/api/drizzle/*_audit_immutable.sql` (custom migration) | migration | event-driven | RESEARCH Pattern 7 (trigger SQL) | none |
| `apps/api/src/platform/auth/*` | middleware/service | request-response | RESEARCH Pattern 6, ASVS V2/V3 | none |
| `apps/api/src/platform/jobs/*` | service | event-driven | RESEARCH Pattern 3 | none |
| `apps/api/src/platform/audit/*` | service | CRUD (append-only) | RESEARCH Pattern 7 | none |
| `apps/api/src/platform/crypto/*` | utility | transform | RESEARCH Don't Hand-Roll (AES-256-GCM, `iv\|\|tag\|\|ciphertext`) | none |
| `apps/api/src/platform/clock/*` | utility | transform | RESEARCH Data Model (`todayBucharest`) | none |
| `apps/api/src/cli/seed-owner.ts` | utility/CLI | CRUD | RESEARCH "Owner seed CLI (D-09)" | none |
| `apps/api/src/modules/{identity,company,clients,catalog,numbering,fiscal-rules}/` | controller+service+repo | CRUD | RESEARCH Patterns 1, 2, 5, 7 and "API surface" | none |
| `apps/api/src/modules/anaf/*` (port, adapter, mapper) | service | request-response (outbound) | RESEARCH Pattern 4 + "ANAF public CUI lookup: verified contract" | none |
| `packages/fiscal/src/*` (money, cui, cnp, iban, vat-resolve, number-format, ro-text, client-diff) | utility (pure) | transform | RESEARCH CUI check-digit code, Pattern 1 SQL, Pattern 2 format helper | none |
| `packages/contracts/src/*` | model (Zod) | transform | RESEARCH Pitfall 9 (`decimalString`), county code list | none |
| `apps/api/test/global-setup.ts`, `test/helpers/*`, `vitest.config.ts` | test | n/a | RESEARCH "Vitest global setup" | none |
| `apps/api/test/*.test.ts`, `packages/fiscal/test/*.test.ts` | test | n/a | RESEARCH "Validation Architecture" test map | none |
| `apps/api/test/fixtures/anaf/*.json` | test fixture | n/a | RESEARCH Wave 0 (capture CUIs 14399840, 5022670, 2816464, plus 404/400 bodies) | none |
| `deploy/docker-compose.yml`, `Caddyfile`, `Dockerfile`, `scripts/{backup,restore-test}.sh` | config/ops | n/a | RESEARCH Pitfall 6, 7, 11; Environment Availability | none |
| `docs/adr/0001-0004*.md` | docs | n/a | RESEARCH Summary (four fixed data-model decisions) | none |

## Pattern Assignments (concrete references)

All excerpts live in 01-RESEARCH.md; copy from these line ranges.

- **Fastify + Zod wiring** (validator/serializer compilers, swagger `jsonSchemaTransform`, `hasZodFastifySchemaValidationErrors` error handler): RESEARCH lines 553-563. Set `trustProxy: true` (Pitfall 7, line 491), low `bodyLimit`, pino `redact` for `authorization`, `password`, `refreshToken`, `cnp`.
- **Effective dating** (start-date-only, `UNIQUE(company_id, valid_from)`, `ORDER BY valid_from DESC LIMIT 1` resolver, `fiscal_lock_date` guard): lines 275-288. Implement the pure resolver as `vatStatusOn` / `vatRateOn` in `packages/fiscal`.
- **Numbering** (`UPDATE ... RETURNING next_number - 1`, seed = `lastIssuedNumber + 1`, edit only while `next_number = initial_next_number`, format `` `${prefix} ${String(n).padStart(pad,'0')}` ``): lines 290-301. Required test: 20-way concurrency plus rollback burns nothing.
- **Transactional outbox** (`boss.send(..., { db: fromDrizzle(tx, sql) })`, startup order `start -> createQueue -> work/schedule`, graceful stop): lines 303-317. Phase 1 queues: `maintenance.purge-refresh-tokens` (cron, tz Europe/Bucharest), `system.ping`.
- **Ports** (`AnafLookupPort`, result union `found | not_found | unavailable`; never throw on 404/5xx/timeout): lines 319-320 and 371-416 (branch on status first, `AbortSignal.timeout(8000)`, 1.1 s throttle, Zod-lenient parse, cedilla normalisation, sediu social with domiciliu fiscal fallback, store raw `anaf_snapshot`).
- **Tenancy seam** (`company_id NOT NULL` everywhere except `users`, `refresh_tokens`, `vat_rates`, `fiscal_parameters`; `CompanyContext` required by every repository fn; schema-invariant test): lines 322-323.
- **Refresh rotation** (store `sha256(token)`, `FOR UPDATE`, reuse revokes family, jose HS256 with pinned `algorithms`/`issuer`/`audience`, 15 min exp, claims `sub`, `cid`): lines 325-326.
- **Mutation shape** (validate, write rows, `audit.record(tx, ...)`, optional outbox enqueue, all in one transaction; ANAF lookup happens before the transaction): lines 223-228, 328-338, 345.
- **Audit immutability trigger SQL**: lines 331-337 (ship as `drizzle-kit generate --custom`).
- **CUI check digit**: lines 405-413 (copy verbatim into `packages/fiscal/src/cui.ts`; test values 14399840, 5022670, 2816464, 18547290 valid; 14399841, 99999999 invalid).
- **Decimal money**: `decimalString` Zod type regex `^-?\d+(\.\d{1,4})?$`, reject JSON numbers (Pitfall 9, lines 496-497); decimal.js `ROUND_HALF_UP` behind a `Money` helper (A8).
- **Table definitions and CHECKs**: lines 429-442 (map one-to-one into Drizzle; `numeric` columns return strings; dates via `date(..., { mode: 'string' })`).
- **Test harness** (embedded-postgres pinned `18.7.0-beta.19`, template DB per file, `TEST_DATABASE_URL` override, `"type": "module"`): lines 507-537.
- **Route-auth coverage test** (onRoute hook, public allow-list, expect 401): lines 541-551.
- **Compose**: Postgres 18 volume at `/var/lib/postgresql` (Pitfall 6); API and Postgres ports unpublished; secrets via `env_file`, never defaulted.

## Shared Patterns

| Concern | Source | Apply to |
|---------|--------|----------|
| Owner-only auth hook + `CompanyContext` | Pattern 5/6, route-auth test | every route module except `/health`, `/ready`, `/v1/auth/login`, `/v1/auth/refresh` |
| Zod `.strict()` bodies, stable error codes (`validation_error`, `not_found`, `conflict`, `fiscal_lock`, `anaf_unavailable`) | "API surface", Security V5 | all modules |
| Archive not delete (`archived_at`) | Anti-Patterns line 346 | clients, services, series, bank accounts |
| `normalizeRoText` on all free-text input | Pitfall 2, line 448 | clients, company, services mappers |
| Audit row in same transaction | Pattern 7 | every master-data mutation |

## No Analog Found

Everything: the repository has no application source. Planner should treat 01-RESEARCH.md as the sole reference and establish conventions (naming `@bh/api`, `@bh/fiscal`, `@bh/contracts`; module layout from "Recommended Project Structure") in the first scaffold plan. Later phases should then use Phase 1 files as analogs.

## Metadata

**Analog search scope:** whole repo (git-tracked files: README.md, `.planning/`, `.claude/` only)
**Files scanned:** repo tree check plus 01-RESEARCH.md in full
**Pattern extraction date:** 2026-12-15
