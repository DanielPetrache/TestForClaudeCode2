# Phase 1: Foundation & Master Data - Research

**Researched:** 2026-12-15
**Domain:** Fastify + Drizzle + Postgres modular-monolith foundation for a Romanian fiscal invoicing app (owner-only API, effective-dated master data, ANAF public CUI lookup, pg-boss outbox, Docker Compose skeleton)
**Confidence:** HIGH for stack behaviour and the ANAF lookup contract (both exercised live in this session); MEDIUM for fiscal-rule seeds and CIUS-RO-facing field formats (secondary sources, flagged below)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

### CUI autofill (BASE-03)
- **D-01:** Autofill from the public ANAF API returns name, structured address (county/sector), Reg. Com. number and client VAT-payer status.
- **D-02:** Re-looking up a CUI on an existing client shows a diff of changes and requires user confirmation; nothing is overwritten silently. Issued invoices are never affected.
- **D-03:** If ANAF is down or the CUI is not found, the user can fill the client manually and save, with a visible "not verified at ANAF" warning.
- **D-04:** Three client types with different fields: Romanian company (CUI), individual (CNP optional), foreign/external. Prepares B2C and EU/non-EU for Phase 4 e-Factura. — **Reversibility:** costly — client type shapes schema, forms and later XML mapping.

### Numbering series & SmartBill seeding (BASE-05)
- **D-05:** Two series in the schema from day one: invoices, and proformas (separate, non-fiscal; proformas themselves ship in v2).
- **D-06:** Seed = last issued number from SmartBill; the next issued invoice takes last + 1 automatically.
- **D-07:** Number format = series prefix + continuous number (e.g. "ABC 0042"), no yearly reset. Per-series yearly reset may be added later. — **Reversibility:** one-way — format of issued numbers is a fiscal record once invoices exist.
- **D-08:** Only the counter is brought over from SmartBill; no history in v1. Historical import is deferred (v2+).

### Owner login & deploy skeleton
- **D-09:** The single owner account is created by a CLI/env seed command run on the server; there is no public signup endpoint.
- **D-10:** Sessions: access JWT 15 min, refresh token 30 days with rotation (refresh stored in SecureStore on the phone, Phase 3).
- **D-11:** Docker Compose (api + postgres + Caddy) runnable locally plus a deploy skeleton; the real VPS move happens before Phase 4 (HTTPS needed for the ANAF callback).
- **D-12:** Backups in Phase 1: a Postgres backup script plus a tested local restore only. Scheduling and off-site shipping come with the real deploy.

### Claude's Discretion
- VAT status periods: entry/edit UX, overlap and gap rules, editing past periods once invoices exist (not discussed; apply effective-dated data and prevent changes that would alter issued invoices).
- Services catalog: unit of measure, price with/without VAT, archive vs delete (not discussed; prefer archive over delete, VAT rate per service as required by BASE-04).
- Account/session implementation details beyond D-09/D-10 (stack already fixed: jose, @node-rs/argon2, rate-limited auth routes).

### Deferred Ideas (OUT OF SCOPE)
- Import of SmartBill invoice history (v2+).
- Optional per-series yearly numbering reset.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| BASE-02 | Company profile (PFA, CUI, address, IBAN, VAT status periods with effective dates) | `companies`, `company_bank_accounts`, `company_vat_periods` (start-date-only model, no gaps/overlaps by construction), `vat_rates` + `fiscal_parameters` dated rules, `vatStatusOn(date)` resolver, IBAN/CUI validators, `fiscal_lock_date` guard |
| BASE-03 | Clients with structured address (county, sector) and CUI autofill from public ANAF API | Live-verified ANAF `PlatitorTvaRest/v9/tva` contract, response-to-client mapper, cedilla normalisation, diff-and-confirm endpoints, three client types, manual fallback with `anaf_verified_at = null` |
| BASE-04 | Services catalog (name, price, VAT rate) | `services` table: net `unit_price` NUMERIC, `vat_category` resolved against dated `vat_rates`, UN/ECE unit code, archive not delete |
| BASE-05 | Numbering series configurable and seedable from SmartBill | `numbering_series` (prefix, pad width, `initial_next_number`, `next_number`), seed = last + 1, locked-after-first-use rule, `allocateNumber` primitive proven by a 20-way concurrency test |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

Extracted from `.claude/CLAUDE.md`. Treat as locked, same authority as CONTEXT.md.

- **Stack is fixed:** Node.js 24 LTS, TypeScript `~6.0.3` (NOT 7.x), Fastify 5.12.9, Zod 4.6.7, `fastify-type-provider-zod` 7.0.0, `@fastify/swagger` 9.10.0, Drizzle ORM `0.45.4` (stable, NOT 1.0 RC) + drizzle-kit 0.31.11, `pg` 8.23.1, decimal.js 10.6.0, pg-boss 12.x, jose 6.3.1, `@node-rs/argon2` 2.2.2, pino 10, vitest 5.1.2, tsx 4.23.16, pnpm workspaces monorepo, Docker Compose + Caddy, PostgreSQL 17 or 18.
- **Forbidden:** JS `number` for money/VAT; `axios`/`got` (use native `fetch`); Redis/BullMQ initially; DB sequences for fiscal numbers (numbering allocated in a locked transaction); NativeWind; multi-tenant machinery (RLS, per-tenant schemas, subscriptions); Drizzle `1.0.0-rc.x`; `typescript@latest`.
- **Required seams:** `company_id` column on every business table from day one; money as `NUMERIC` in Postgres and decimal strings across the API; fiscal logic in a pure, heavily unit-tested `packages/fiscal` with no I/O; Zod contracts shared via `packages/contracts`.
- **Constraints:** Legal compliance (ANAF/Romanian rules); single user + single company; Romanian primary UI language; cost-sensitive infrastructure; HTTPS mandatory later for ANAF callback.
- **Workflow:** all repo edits go through a GSD command (`/gsd-execute-phase` for this phase).
- **Security:** `security_enforcement` is on, ASVS level 1, block on `high` (from `.planning/config.json`).

## Summary

Phase 1 is a greenfield scaffold plus five data modules. Nothing in the repository exists yet (only `.planning/` and `.claude/`), so the first plan must create the pnpm workspace, TypeScript/ESLint/Vitest config, the Drizzle schema + migrations, the Fastify app skeleton and the compose deploy skeleton before any feature work. Every library in the fixed stack was installed and exercised in a scratch directory on this machine (Windows 10, Node 26.15.0): Fastify + `fastify-type-provider-zod` validation/serialization/OpenAPI, `@fastify/rate-limit`, jose JWT sign/verify, argon2id hash/verify, decimal.js, pg-boss 12 start/queue/work/schedule, Drizzle `generate` and `generate --custom` migrations, the Drizzle migrator, and a Vitest 5 `globalSetup`. All worked.

Three findings change how the plan should be written. (1) **There is no Docker, psql, pg_dump or pnpm on this machine.** Tests can still run against a real Postgres 18.7 via the `embedded-postgres` npm package (verified: multi-connection, `btree_gist`, exclusion constraints, pg-boss, 20-way row-lock concurrency all work), but the embedded binaries ship no `pg_dump`/`pg_restore`, so the D-11/D-12 deliverables (compose up, backup script, tested restore) can only be verified after Docker Desktop is installed. Plan those as a `checkpoint:human-action` with scripted verification. (2) **The ANAF public lookup was called live** and its real response differs from ANAF's own doc in three ways that the mapper must handle: no `cod/message` wrapper, "not found" is HTTP **404** with a JSON body, and all text comes back in **cedilla** diacritics (ş ţ) that must be normalised to comma-below (ș ț). (3) **pnpm 12.29.0 fails `pnpm install` with `ERR_PNPM_IGNORED_BUILDS`** unless packages with install scripts are approved in `pnpm-workspace.yaml` under `allowBuilds`.

The data model rests on four decisions that are one-way or costly once data exists, so the planner should treat them as fixed: effective-dated state is stored as **start dates only** (end is implied by the next row, so gaps and overlaps cannot exist); VAT on a service is a **category resolved against a dated rates table**, never a stored literal rate; clients carry the **ISO 3166-2:RO county code and an integer sector 1-6** rather than free text; and numbering is a **counter row locked inside the caller's transaction** with the seed stored separately so it can only be edited until the first number is allocated.

**Primary recommendation:** Build in this order: workspace + tooling + test harness (embedded Postgres) -> schema/migrations with `company_id` discipline and seed data -> `packages/fiscal` pure functions (money, CUI/IBAN, VAT resolvers, number format, ro-text normalisation, client diff) -> auth + owner seed CLI -> master-data modules -> ANAF client -> pg-boss outbox + audit -> compose/backup skeleton (human checkpoint for Docker).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Owner authentication, token issue/rotation | API / Backend | Database (token hash storage) | Secrets and rotation state must be server-side; mobile only stores the refresh token (Phase 3) |
| Route protection and company scoping | API / Backend | — | `CompanyContext` resolved per request from the JWT; repositories require it |
| Company profile, bank accounts, VAT periods | API / Backend | Database | Business rules (guard against changing history) in the service layer; uniqueness/range invariants in DB constraints |
| Effective-dated rule resolution (`vatStatusOn`, `vatRateOn`) | API / Backend (`packages/fiscal` pure fn) | Database (rows) | Pure function over rows so Phase 2/4 and tests reuse it; clients never resolve rules |
| Client master data + validation (CUI checksum, county/sector) | API / Backend | Database (CHECK constraints) | One validation source in `packages/contracts`/`fiscal`; DB CHECKs as backstop |
| ANAF CUI lookup | API / Backend (adapter behind a port) | — | Public API, but must be throttled to 1 req/s, normalised and never called from the device |
| Services catalog | API / Backend | Database | Plain CRUD; VAT rate resolved server-side from the dated table |
| Numbering counter | Database (row lock) | API / Backend | Gapless guarantee comes from the transactional row lock, not from application logic |
| Audit log | Database (append-only trigger) | API / Backend (writes in same tx) | Immutability enforced where it cannot be bypassed by app bugs |
| Background jobs / outbox | Database (pg-boss tables) | API / Backend (worker role) | Job rows commit atomically with the business change |
| Sensitive-field encryption (client CNP) | API / Backend (`node:crypto` AES-256-GCM) | — | Key lives in env/secret store, never in the DB |
| TLS termination, reverse proxy | CDN / Static tier equivalent (Caddy) | — | Caddy handles certificates; API trusts the proxy for client IP |
| Backup / restore | Database / ops scripts | — | `pg_dump` inside the postgres container; restore proven into a scratch DB |

## Standard Stack

### Core

All versions confirmed with `npm view` on 2026-12-15 and (except where noted) exercised in a scratch workspace this session. Versions match `.claude/CLAUDE.md`.

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js | 24 LTS (target); dev box has 26.15.0 | Runtime | Fixed by CLAUDE.md. Everything below ran on 26.15.0 here; the Docker image should be `node:24-*` [ASSUMED: image tag name] |
| typescript | `~6.0.3` (6.0.3 exists on registry; `latest` is 7.0.2, do NOT use) | Language | Pinned by CLAUDE.md [VERIFIED: npm registry, `npm view typescript dist-tags` shows latest 7.0.2; `typescript@6.0.3` resolves] |
| fastify | 5.12.9 | HTTP server | [VERIFIED: npm registry] exercised: routes, inject, hooks |
| zod | 4.6.7 | Validation / contracts | `import { z } from 'zod'` is v4; `z.iso.date()` works [VERIFIED: ran in scratch] |
| fastify-type-provider-zod | 7.0.0 | Zod to Fastify validator/serializer/OpenAPI | `setValidatorCompiler`, `setSerializerCompiler`, `jsonSchemaTransform`, `hasZodFastifySchemaValidationErrors` [VERIFIED: ran in scratch; README via unpkg] |
| @fastify/swagger | 9.10.0 | OpenAPI document | `app.swagger().paths` lists routes [VERIFIED: ran in scratch] |
| @fastify/rate-limit | 11.3.0 | Auth route throttling | Per-route `config.rateLimit` returned 429 on third call [VERIFIED: ran in scratch] |
| drizzle-orm | 0.45.4 | Typed SQL | `numeric` columns return JS `string` [VERIFIED: ran; `select 12.50::numeric(14,2)` -> `'12.50'`] |
| drizzle-kit | 0.31.11 | Migrations | `generate` and `generate --custom` both produce numbered SQL + `meta/_journal.json` [VERIFIED: ran in scratch] |
| pg | 8.23.1 | Driver | [VERIFIED: npm registry; used by Drizzle `node-postgres`] |
| decimal.js | 10.6.0 | Money / VAT arithmetic | `0.1+0.2 = 0.3`, `ROUND_HALF_UP` to 2 dp worked [VERIFIED: ran in scratch] |
| pg-boss | 12.42.1 (CLAUDE.md says 12.42.0; 12.42.1 is current) | Outbox + cron | Named export `import { PgBoss, fromDrizzle } from 'pg-boss'`; `createQueue` -> `work` -> `send`; `schedule(..., { tz })` [VERIFIED: ran in scratch] |
| jose | 6.3.1 | Access JWT | `SignJWT`/`jwtVerify` with issuer/audience/algorithms [VERIFIED: ran in scratch] |
| @node-rs/argon2 | 2.2.2 | Password hashing | Defaults to `$argon2id$v=19$m=19456,t=2,p=1`; prebuilt binary loaded on Windows [VERIFIED: ran in scratch] |
| pino | 10.4.0 | Logging (Fastify built-in) | Use `redact` for tokens/passwords/CNP [VERIFIED: npm registry] |
| @fastify/sensible | 6.0.8 | `httpErrors` helpers | [VERIFIED: npm registry] |
| @fastify/helmet | 13.2.1 | Security headers | [VERIFIED: npm registry] |
| @fastify/cors | 11.4.3 | CORS (empty allow-list by default) | [VERIFIED: npm registry] |
| fastify-plugin | 6.0.1 | Decorator/hook encapsulation breaking | [VERIFIED: npm registry] |
| node:crypto AES-256-GCM | built in | Encrypt client CNP at rest | No dependency; key from `DATA_ENCRYPTION_KEY` env |
| native `fetch` | built in | ANAF lookup | Worked from this machine: HTTP 200/404/400 observed (see ANAF section) |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| ibantools | 4.5.4 | IBAN mod-97 validation | Company and bank-account IBAN. `isValidIBAN` is strict: it returns `false` for spaced input, so call `electronicFormatIBAN` first [VERIFIED: ran; registry example `RO49AAAA1B31007593840000` true, last digit changed false, spaced false] |
| vitest | 5.1.2 | Tests | `globalSetup` + `provide`/`inject` pattern verified [VERIFIED: ran, 1 test passed] |
| tsx | 4.23.16 | Run TS (dev server, seed CLI, scripts) | [VERIFIED: npm registry] |
| embedded-postgres | `18.7.0-beta.19` (PG 18.7 binaries; the package's `latest` tag is a PG 19 beta, do NOT use it) | Real Postgres for tests on machines without Docker | Dev dependency only. Windows x64 binary downloaded and ran; `btree_gist` loads; exclusion constraint rejects overlap with SQLSTATE 23P01 [VERIFIED: ran in scratch] |
| @types/pg, @types/node | 8.23.1 / `^24` to match Node 24 | Types | [VERIFIED: npm registry; pick @types/node major to match the deployed Node] |
| eslint + typescript-eslint | 10.17.0 / 8.76.0 | Lint | Per CLAUDE.md; confirm ESLint 10 vs config plugins at scaffold [CITED: .claude/CLAUDE.md] |
| pnpm | 12.29.0 | Workspace manager | Not installed on this machine; install with `npm i -g pnpm@12.29.0` or run via `npx pnpm@12.29.0`. See pnpm gotcha below [VERIFIED: ran a workspace install] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `embedded-postgres` for tests | Testcontainers / Docker Postgres | Needs Docker (absent here). Keep `TEST_DATABASE_URL` override so CI or a dev with Docker can point tests at a container |
| `embedded-postgres` | `@electric-sql/pglite` | Single-connection WASM; cannot prove the row-lock concurrency test and is unlikely to host pg-boss. Rejected |
| `ibantools` | 10-line own mod-97 | Own code is feasible but is a "don't hand-roll" item; the library is tiny. See legitimacy note |
| start-date-only effective dating | `daterange` + `EXCLUDE USING gist` | Exclusion constraint works (verified) and is the right tool if rows ever need explicit gaps. Start-date-only is simpler, has no gap state, and needs no extension. Use `btree_gist` only if a later phase needs explicit ranges |

**Installation (apps/api; run from repo root with pnpm 12):**
```bash
pnpm add --filter @bh/api fastify@5.12.9 fastify-plugin@6.0.1 zod@4.6.7 fastify-type-provider-zod@7.0.0 \
  @fastify/swagger@9.10.0 @fastify/rate-limit@11.3.0 @fastify/helmet@13.2.1 @fastify/cors@11.4.3 @fastify/sensible@6.0.8 \
  drizzle-orm@0.45.4 pg@8.23.1 pg-boss@12.42.1 jose@6.3.1 @node-rs/argon2@2.2.2 decimal.js@10.6.0 pino@10.4.0
pnpm add --filter @bh/api -D drizzle-kit@0.31.11 vitest@5.1.2 tsx@4.23.16 typescript@~6.0.3 @types/pg@8.23.1 @types/node@^24 embedded-postgres@18.7.0-beta.19
pnpm add --filter @bh/fiscal decimal.js@10.6.0 ibantools@4.5.4
```

**pnpm 12 gotcha (required in `pnpm-workspace.yaml`):** without it `pnpm install` exits non-zero with `ERR_PNPM_IGNORED_BUILDS`. [VERIFIED: ran; error text "Ignored build scripts: @embedded-postgres/windows-x64@18.7.0-beta.19", fixed by the config below]
```yaml
packages:
  - "apps/*"
  - "packages/*"
allowBuilds:
  "@embedded-postgres/windows-x64": true
  "@embedded-postgres/linux-x64": true
  # add esbuild etc. as pnpm reports them; `pnpm approve-builds --all` lists/approves pending ones
```

## Package Legitimacy Audit

Seam: `gsd-tools query package-legitimacy check --ecosystem npm ...` run 2026-12-15. `postinstall` signal was `null` for every package. The seam's `SUS` verdicts here come only from two heuristic reasons: `too-new` (the *latest version* was published within days, which is normal for actively released projects) and `unknown-downloads` (the downloads lookup returned no number). Every package has a public GitHub source repo reported by the registry. Package names all come from `.claude/CLAUDE.md` (a project-approved list) except the three marked below.

| Package | Registry | Latest published | Weekly downloads | Source Repo | Verdict | Disposition |
|---------|----------|------------------|------------------|-------------|---------|-------------|
| zod | npm | 2026-10-12 | 481M | colinhacks/zod | OK | Approved |
| fastify-type-provider-zod | npm | 2026-06-24 | 2.4M | turkerdev/fastify-type-provider-zod | OK | Approved |
| drizzle-orm | npm | 2026-10-08 | 54M | drizzle-team/drizzle-orm | OK | Approved |
| drizzle-kit | npm | 2026-09-21 | 45M | drizzle-team/drizzle-orm | OK | Approved |
| pg | npm | 2026-09-30 | 115M | brianc/node-postgres | OK | Approved |
| decimal.js | npm | 2025-07-06 | 157M | MikeMcl/decimal.js | OK | Approved |
| @node-rs/argon2 | npm | 2026-10-06 | 3.4M | napi-rs/node-rs | OK | Approved |
| typescript | npm | 2026-07-08 | 486M | microsoft/TypeScript | OK | Approved (pin `~6.0.3`) |
| @fastify/cors | npm | 2026-11-13 | 11M | fastify/fastify-cors | OK | Approved |
| fastify | npm | 2026-12-11 | 25M | fastify/fastify | SUS (too-new) | `fastify` [WARNING: flagged as suspicious — verify before using.] Established project, pin 5.12.9 per CLAUDE.md |
| pg-boss | npm | 2026-12-15 | 6.3M | timgit/pg-boss | SUS (too-new) | `pg-boss` [WARNING: flagged as suspicious — verify before using.] Established; 12.42.1 published hours ago; 12.42.0 also installs; pin exact |
| jose | npm | 2026-12-08 | 266M | panva/jose | SUS (too-new) | `jose` [WARNING: flagged as suspicious — verify before using.] Pin 6.3.1 |
| vitest | npm | 2026-11-25 | 207M | vitest-dev/vitest | SUS (too-new) | `vitest` [WARNING: flagged as suspicious — verify before using.] |
| tsx | npm | 2026-12-12 | n/a | privatenumber/tsx | SUS (too-new, no download figure) | `tsx` [WARNING: flagged as suspicious — verify before using.] |
| pino, @fastify/swagger, @fastify/helmet, @fastify/rate-limit, @fastify/sensible, fastify-plugin, @types/pg, @types/node | npm | various 2026 | n/a | fastify/pino orgs | SUS (no download figure and/or too-new) | Each [WARNING: flagged as suspicious — verify before using.] All are in CLAUDE.md's approved stack |
| ibantools | npm | 2026-04-10 | n/a | Simplify/ibantools | SUS (no download figure) | `ibantools` [WARNING: flagged as suspicious — verify before using.] **Not in CLAUDE.md; introduced by this research; tag [ASSUMED]**. Ran correctly on a registry example. Alternative: own tested mod-97 function |
| embedded-postgres | npm | 2026-11-23 | n/a | leinelissen/embedded-postgres | SUS (too-new, no figure) | `embedded-postgres` [WARNING: flagged as suspicious — verify before using.] **Not in CLAUDE.md; test-only devDependency; tag [ASSUMED]**. Downloads ~42 MB Postgres binaries from a platform package at install |
| date-fns | npm | 2026-05-29 | n/a | date-fns/date-fns | SUS (no figure) | Not needed in Phase 1 (use `Intl.DateTimeFormat`); do not install |

**Packages removed due to SLOP verdict:** none.
**Packages flagged as suspicious (SUS):** all rows above marked SUS. The reasons are heuristic only. Recommendation to the planner: add **one** `checkpoint:human-verify` task immediately before the first `pnpm install` that asks the owner to confirm the exact pinned dependency list in the plan (rather than one checkpoint per package), and add a second explicit confirmation for the two packages that are not in CLAUDE.md (`ibantools`, `embedded-postgres`).
*Packages introduced by this research and not in CLAUDE.md are tagged `[ASSUMED]` for legitimacy purposes even though `npm view` returns them and they ran correctly.*

## Architecture Patterns

### System Architecture Diagram

```
 curl / tests / (Phase 3 mobile)                         Caddy (TLS, reverse proxy)
              |                                                  |
              +------------- HTTPS /v1/* JSON -------------------+
                                       |
                    +------------------v-------------------+
                    | Fastify app (apps/api)               |
                    |  onRequest: pino req-id, helmet      |
                    |  PUBLIC: /health /ready              |
                    |          POST /v1/auth/login   (rate-limited)
                    |          POST /v1/auth/refresh (rate-limited)
                    |  PROTECTED scope: JWT verify (jose)  |
                    |     -> CompanyContext{userId,companyId} (membership lookup)
                    +--------+-----------+-----------+-----+
                             |           |           |
              +--------------v--+  +-----v------+  +-v--------------------+
              | company module  |  | clients    |  | catalog / series     |
              | profile, banks, |  | CRUD,      |  | services CRUD,       |
              | VAT periods     |  | diff/apply |  | numbering CRUD,      |
              +--------+--------+  +-----+------+  | allocateNumber()     |
                       |                 |         +----------+-----------+
                       |        +--------v----------+         |
                       |        | anaf-lookup port  | (fetch, 1 req/s throttle, 8 s timeout,
                       |        | adapter + mapper  |  Zod-parsed, cedilla -> comma-below)
                       |        +--------+----------+         |
                       |                 | HTTPS POST webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva
                       |                 v
                       |           [ ANAF public API ] --404--> "not_found" / 5xx,timeout --> "unavailable"
                       |
        every mutation: one DB transaction
          1. validate (Zod from packages/contracts, pure rules from packages/fiscal)
          2. write business rows (company_id on every row)
          3. audit.record(tx, ctx, action, entity, before/after)      --> audit_events (append-only trigger)
          4. outbox.enqueue(tx, queue, data)  [only when a side effect exists] --> pgboss.job (same tx)
                       |
        +--------------v----------------------------------------------+
        | PostgreSQL 18: public schema (drizzle) + pgboss schema      |
        |  UNIQUE(company_id, valid_from)  CHECK constraints          |
        |  numbering_series row lock  |  audit_events triggers        |
        +--------------^----------------------------------------------+
                       |  pg-boss worker (same image, RUN_WORKER=true)
        +--------------+--------------+
        | maintenance.purge-refresh-tokens (daily cron, Europe/Bucharest)
        | system.ping (smoke / test)  [Phase 2+ add pdf, email; Phase 4 efactura]
        +-------------------------------------------------------------+
```

### Recommended Project Structure
```
/                              # repo root
├── package.json               # private, "type":"module", packageManager pnpm@12.29.0
├── pnpm-workspace.yaml        # packages + allowBuilds
├── tsconfig.base.json         # strict, ES2023, moduleResolution bundler or nodenext (pick one, apply everywhere)
├── eslint.config.mjs
├── .nvmrc                     # 24
├── .env.example
├── apps/
│   └── api/
│       ├── drizzle.config.ts
│       ├── drizzle/           # generated SQL migrations + meta/_journal.json (committed)
│       ├── src/
│       │   ├── main.ts        # build app, start, optional worker
│       │   ├── app.ts         # buildApp(deps) for tests
│       │   ├── config.ts      # Zod-parsed env
│       │   ├── cli/seed-owner.ts
│       │   ├── db/{schema/*.ts, client.ts, migrate.ts}
│       │   ├── platform/{auth,jobs,audit,crypto,clock,http-errors}/
│       │   └── modules/{identity,company,clients,anaf,catalog,numbering,fiscal-rules}/
│       └── test/{global-setup.ts, helpers/, *.test.ts}
├── packages/
│   ├── contracts/             # Zod schemas (request/response), decimalString, enums
│   └── fiscal/                # PURE, no I/O: money, cui, cnp, iban, vat-resolve, number-format, ro-text, client-diff
├── deploy/
│   ├── docker-compose.yml     # caddy + api + postgres (+ worker role via env)
│   ├── Caddyfile
│   ├── Dockerfile (api)       # or apps/api/Dockerfile
│   └── scripts/{backup.sh, restore-test.sh}
└── docs/adr/                  # 0001 effective-dating, 0002 numbering, 0003 client-types, 0004 outbox
```
`apps/mobile` arrives in Phase 3; do not create it now.

### Pattern 1: Start-date-only effective dating (VAT status, VAT rates, fiscal parameters)
**What:** Each row is `(company_id?, key, valid_from, value)`. A row is in force from `valid_from` until the next row's `valid_from`. `UNIQUE(company_id, valid_from)` is the only constraint needed. Gaps and overlaps cannot exist.
**When to use:** `company_vat_periods`, `vat_rates` (category, valid_from), `fiscal_parameters` (key, valid_from).
**Why not ranges:** ranges allow a state the business forbids (a gap). Exclusion-constraint approach was verified to work and is the fallback if explicit end dates are ever required.
**Example:**
```sql
-- regime in force on date $2 (returns zero rows before the first period = "no regime defined")
SELECT status, vat_number, valid_from
FROM company_vat_periods
WHERE company_id = $1 AND valid_from <= $2::date
ORDER BY valid_from DESC
LIMIT 1;
```
Guard (Claude's-discretion area, recommended): `companies.fiscal_lock_date date NULL`, set by Phase 2's issue transaction to the latest issued invoice date. Service layer rejects insert/update/delete of any period whose `valid_from <= fiscal_lock_date`. In Phase 1 the column exists and stays NULL; test the guard by setting it directly. Corrections to the regime in force at the lock date are made by inserting a *new* later period, never by editing.

### Pattern 2: Counter row locked inside the caller's transaction (numbering)
**What:** `numbering_series.next_number` is advanced with one `UPDATE ... RETURNING` inside the issuing transaction. The row lock serialises concurrent issuers; a rollback releases the lock and burns nothing. `initial_next_number` stores the seed separately.
**Verified:** 20 concurrent transactions using `SELECT ... FOR UPDATE` then `UPDATE` on the same row yielded `43..62` with no gap or duplicate on PG 18.7 (scratch run). `UPDATE ... RETURNING` is the same lock; the plan's test must prove whichever is shipped.
```sql
-- allocate (call only inside the transaction that also writes the invoice)
UPDATE numbering_series
SET next_number = next_number + 1
WHERE id = $1 AND company_id = $2 AND archived_at IS NULL
RETURNING next_number - 1 AS allocated, prefix, pad_width;
```
Format helper (pure, in `packages/fiscal`): `` `${prefix} ${String(n).padStart(padWidth, '0')}` `` gives `ABC 0042` (D-07). A number longer than `padWidth` simply grows.
Seed rule: `POST /v1/series { prefix, padWidth, documentType, lastIssuedNumber }` stores `initial_next_number = next_number = lastIssuedNumber + 1` (D-06). `PATCH` may change prefix/pad/seed only while `next_number = initial_next_number` (nothing allocated yet). DB `CHECK (next_number >= initial_next_number AND initial_next_number >= 1)`.

### Pattern 3: Transactional outbox with pg-boss + Drizzle (verified)
**What:** enqueue a job in the same transaction as the business write. Rollback leaves no job.
```ts
// Source: pgboss.io/api/adapters (fromDrizzle) + scratch run 2026-12-15 (rollback -> 0 rows, commit -> 1 row)
import { PgBoss, fromDrizzle } from 'pg-boss';
import { sql } from 'drizzle-orm';

await db.transaction(async (tx) => {
  await tx.insert(clients).values(row);
  await audit.record(tx, ctx, 'client.created', 'client', row.id, { after: scrubbed });
  await boss.send('system.ping', { clientId: row.id }, { db: fromDrizzle(tx, sql) });
});
```
Startup order: `new PgBoss(connectionString)`, `boss.on('error', ...)`, `await boss.start()` (creates/migrates schema `pgboss`), then `await boss.createQueue(name)` for each queue (idempotent, call every start), then `boss.work(name, handler)` (handler receives an **array** of jobs) and `boss.schedule(name, cron, data, { tz: 'Europe/Bucharest' })`. Shutdown: `await boss.stop({ graceful: true, timeout })`. Run the worker in the API process when `RUN_WORKER=true` (default true) to honour D-11's "api + postgres + Caddy"; the same image can be started as a separate service later with `RUN_API=false`.
Phase 1 real jobs: `maintenance.purge-refresh-tokens` (daily cron) and `system.ping` (smoke). No ANAF/email/PDF jobs yet.

### Pattern 4: Ports around outside systems
`AnafLookupPort { lookup(cui, onDate): Promise<AnafLookupResult> }` with a real fetch adapter and a fake for tests. Result is a discriminated union: `{ status: 'found', company } | { status: 'not_found' } | { status: 'unavailable', reason }`. Never throw for HTTP 404/5xx/timeouts. Phase 4's ANAF e-Factura client copies this seam.

### Pattern 5: Tenancy seam
`company_id uuid NOT NULL REFERENCES companies(id)` on every business table; request-scoped `CompanyContext { userId, companyId }` is a required argument of every repository function; all uniqueness constraints are composite with `company_id`. No RLS, no tenant admin. `users` and `refresh_tokens` are user-scoped (no `company_id`); `vat_rates` and `fiscal_parameters` are country-level reference data (no `company_id`). A schema test asserts every public table is either in the allow-list or has `company_id NOT NULL`.

### Pattern 6: Refresh-token rotation with reuse detection
`refresh_tokens(id uuid pk, family_id uuid, user_id, token_hash text unique, issued_at, expires_at (issued + 30 d), rotated_at null, revoked_at null)`. Token = 32 random bytes base64url; store only `sha256(token)`. `POST /v1/auth/refresh` in one transaction: `SELECT ... FOR UPDATE` the row by hash; if missing/expired/revoked -> 401; if already `rotated_at` set -> **revoke the whole family** and 401; else mark rotated, insert the successor in the same family, return a new access JWT + new refresh token. Access JWT: HS256 via jose, `iss`/`aud` fixed, `exp` 15 min, claims `sub` (user id) and `cid` (company id); `jwtVerify` must pass `algorithms: ['HS256']`, `issuer`, `audience`. Secret from `JWT_SECRET` (>= 32 bytes, Zod-checked at boot). The phone must serialise refresh calls (single-flight) in Phase 3; strict reuse detection will otherwise log the owner out on a double refresh. Decide in plan whether to add a short grace window (default recommendation: no grace, document the Phase 3 requirement).

### Pattern 7: Mutation = validate -> write -> audit in one transaction
`audit_events(id uuid pk, company_id, actor_user_id, action text, entity_type text, entity_id uuid, occurred_at timestamptz default now(), request_id text, payload jsonb)`. Append-only is enforced in SQL, not in app code:
```sql
CREATE FUNCTION audit_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_events is append-only'; END $$;
CREATE TRIGGER audit_events_no_update_delete BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION audit_events_immutable();
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION audit_events_immutable();
```
Payloads use an allow-list of fields and exclude password hashes, tokens and raw CNP. (Ship as a `drizzle-kit generate --custom` migration.)

### Anti-Patterns to Avoid
- **Stored literal VAT rate on a service** (`vat_rate = 21`): goes stale at the next rate change. Store a category and resolve against `vat_rates` on the supply/issue date.
- **Boolean `is_vat_payer` on the company:** use `company_vat_periods`.
- **`number`/`parseFloat` anywhere near money:** Zod `decimalString`, Drizzle `numeric` (string), decimal.js in `packages/fiscal`. Add an ESLint `no-restricted-syntax`/`no-restricted-globals` rule or a unit test that greps API response schemas for `z.number()` on money fields.
- **Free-text county/sector:** store ISO code + integer sector.
- **Calling ANAF inside a DB transaction:** do the lookup first, then open the transaction for the write.
- **Deleting rows:** clients, services, series, bank accounts get `archived_at`; no hard-delete endpoints.
- **`CREATE EXTENSION` assumptions in app code:** extensions go in a custom migration; `btree_gist` is not needed with the start-date model.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Money/VAT arithmetic | float math, ad-hoc `toFixed` | `decimal.js` behind a small `Money` helper in `packages/fiscal` | Float drift breaks later EN 16931 total checks |
| Request validation + OpenAPI | hand-written validators/JSON schema | Zod + `fastify-type-provider-zod` + `@fastify/swagger` | Single contract shared with mobile; verified working |
| JWT | custom HMAC token format | `jose` | Algorithm pinning, claim validation |
| Password hashing | SHA/bcrypt homemade | `@node-rs/argon2` (argon2id defaults m=19456,t=2,p=1) | Verified output string |
| Job queue / cron | `setInterval`, own `jobs` table | `pg-boss` with `fromDrizzle` | `SKIP LOCKED`, retries, cron with tz; transactional enqueue verified |
| Migrations | hand-run SQL | `drizzle-kit generate` (+ `--custom` for triggers/seed) and `drizzle-orm/node-postgres/migrator` | Journal + ordering; migrator verified against a real DB |
| IBAN validation | own country-length table | `ibantools` (normalise first) | mod-97 plus per-country length |
| Rate limiting | in-memory counters | `@fastify/rate-limit` per route | Verified 429 behaviour; remember `trustProxy` behind Caddy |
| Encryption | own cipher | `node:crypto` AES-256-GCM with random 12-byte IV, store `iv||tag||ciphertext` | Never invent a scheme |
| Test Postgres | mocks of `pg` | real Postgres via `embedded-postgres` | Constraints, triggers, locks are the behaviour under test |
| CUI check digit | looked-up lists | the 9-weight right-aligned algorithm below (tiny, verified against 4 real CUIs) | It is a 10-line fixed standard; keep it in `packages/fiscal` with tests. Exception to "don't hand-roll" because no maintained library is in the approved stack |

**Key insight:** The risk in this phase is not library capability, it is invariants that must live in the database (uniqueness, CHECKs, append-only triggers, row-locked counters) so later phases cannot bypass them with an application bug.

## Runtime State Inventory

Not applicable. Greenfield phase (no rename, refactor or migration of existing runtime state). Verified: repository contains only `README.md`, `.claude/` and `.planning/`; no application code, databases or registered services.

## ANAF public CUI lookup: verified contract

**Endpoint (official):** `POST https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva`, version v9 "publicat în data de 04.02.2025", instructions at `https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/doc_WS_V9.txt` [CITED: static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_sincron.html]. `Content-Type: application/json`, no auth. Body is a JSON array `[{"cui": 14399840, "data": "2026-12-15"}]` (`cui` numeric without `RO`, `data` = `YYYY-MM-DD`). Limits: **max 100 CUIs per request and 1 request per second per client** [CITED: ANAF doc_WS_V9.txt]. Official doc warns overload "va fi pedepsita".

**Live behaviour observed 2026-12-15 from this machine** (public companies only; no personal data sent):

| Case | Request | Result |
|------|---------|--------|
| Found | CUI 14399840 | HTTP **200**, body starts `{"found":[{...}],"notFound":[]}` (no `cod`/`message` wrapper, unlike the doc) |
| Not found | CUI 99999999 | HTTP **404**, body `{"found":[],"notFound":[99999999]}` |
| Malformed | `"cui":"abc"` | HTTP **400**, Spring-style `{"timestamp":..,"status":400,"error":"Bad Request","path":"/PlatitorTvaRest/v9/tva"}` |

**Response shape (verbatim keys from the live 200 response):**
- `found[0].date_generale`: `data`, `cui` (number), `denumire`, `adresa` (one-line text), `telefon`, `fax`, `codPostal`, `act`, `stare_inregistrare`, `data_inreg_Reg_RO_e_Factura`, `organFiscalCompetent`, `forma_de_proprietate`, `forma_organizare`, `forma_juridica`, `statusRO_e_Factura` (bool), `data_inregistrare`, `nrRegCom`, `cod_CAEN`, `iban`
- `found[0].inregistrare_scop_Tva`: `scpTVA` (bool), `perioade_TVA` (array of `{data_inceput_ScpTVA, data_sfarsit_ScpTVA, data_anul_imp_ScpTVA, mesaj_ScpTVA}`)
- `found[0].inregistrare_RTVAI`: `statusTvaIncasare` (bool, VAT on collection) and date fields
- `found[0].stare_inactiv`: `statusInactivi` (bool) and date fields
- `found[0].inregistrare_SplitTVA`: `statusSplitTVA` (bool) and date fields
- `found[0].adresa_sediu_social`: `sdenumire_Localitate`, `sdenumire_Strada`, `snumar_Strada`, `scod_Localitate`, `sdenumire_Judet`, `scod_Judet`, `scod_JudetAuto`, `sdetalii_Adresa`, `scod_Postal`, `stara`
- `found[0].adresa_domiciliu_fiscal`: same fields with a `d` prefix (`ddenumire_Localitate`, `dcod_JudetAuto`, `dcod_Postal`, `dtara`, ...)

**Facts the mapper depends on (all from live responses):**
- Bucharest: `scod_JudetAuto = "B"`, `sdenumire_Judet = "MUNICIPIUL BUCUREŞTI"`, `sdenumire_Localitate = "Sector 6 Mun. Bucureşti"`, **`scod_Localitate = "6"` is the sector number** (and `"2"` for the fiscal-domicile address of the same company). Derive `sector = Number(scod_Localitate)` when county is `B`.
- Other counties: `scod_JudetAuto` is `CJ` (Cluj) and `BC` (Bacău), matching the ISO 3166-2:RO suffixes; `sdenumire_Localitate` carries a type prefix (`"Mun. Cluj-Napoca"`, `"Mun. Bacău"`); `scod_Localitate` is a locality code (103, 11), not a sector.
- **Diacritics come back as cedilla forms** (`Ş`, `ţ`, `ş`, `Ţ`) and county names are upper-case. Normalise ş->ș, ţ->ț, Ş->Ș, Ţ->Ț (U+015F/U+0163/U+015E/U+0162 -> U+0219/U+021B/U+0218/U+021A) before storing (PITFALLS #13).
- `sediu social` and `domiciliu fiscal` can differ (the first live company had Sector 6 vs Sector 2). **Recommendation:** map the client address from `adresa_sediu_social`, fall back to `adresa_domiciliu_fiscal` when the registered-office street/locality is empty, and store the full raw response in `anaf_snapshot jsonb`. Flag as Open Question 2.
- `date_generale.iban` was empty in all three probes; do not rely on it.
- Warnings to surface in the lookup result: `stare_inactiv.statusInactivi = true` (inactive taxpayer), `scpTVA = false` (not VAT payer), `statusRO_e_Factura`.
- CUI input normalisation: trim, remove spaces, upper-case, strip a leading `RO` only if followed by digits, then require 2-10 digits plus a valid check digit.

**Check-digit algorithm (verified against CUIs 14399840, 5022670, 2816464, 18547290 valid; 14399841 and 99999999 invalid):**
```ts
// Source: scratch verification 2026-12-15; algorithm per stdnum.ro.cui description
const KEY = [7, 5, 3, 2, 1, 7, 5, 3, 2];
export function isValidCui(raw: string): boolean {
  if (!/^\d{2,10}$/.test(raw)) return false;
  const digits = raw.slice(0, -1).split('').map(Number).reverse(); // right-aligned against the key
  const key = [...KEY].reverse();
  const sum = digits.reduce((s, d, i) => s + d * key[i], 0);
  let check = (sum * 10) % 11;
  if (check === 10) check = 0;
  return check === Number(raw.slice(-1));
}
```

**Client-side adapter rules:** `fetch` with `AbortSignal.timeout(8000)`, header `Content-Type: application/json`, a single-process throttle that guarantees >= 1.1 s between calls (one owner, so a module-level promise chain is sufficient), response parsed with a Zod schema that is **lenient on unknown keys and tolerant of optional fields** (ANAF documents and live output already diverge), and a cap on field lengths before persistence (treat ANAF as untrusted input). Never call the endpoint for 13-digit values (CNP) or for `individual`/`foreign` clients. Use `data` = today's Bucharest date. HTTP 404 -> `not_found`; 400 -> `invalid_input` (our bug or a bad CUI); network error, timeout, 5xx, or an unparseable body -> `unavailable`. Do not cache negative results.

**Diff-and-confirm (D-02):** `GET /v1/anaf/company-lookup?cui=...` returns the normalised proposal and writes nothing. `POST /v1/clients/:id/anaf-diff` returns `{ current, proposed, changes: [{ field, from, to }] }`, writes nothing. The user applies selected fields through the normal `PATCH /v1/clients/:id` with `anafVerified: true` (server sets `anaf_verified_at`, `anaf_snapshot`). The diff is a pure function `diffClient(existing, proposed)` in `packages/fiscal` (unit-testable). Issued invoices are unaffected in Phase 2 because they snapshot by value.

## Data Model (recommended; planner converts to Drizzle)

All fiscal dates are Postgres `date` (Drizzle `date(..., { mode: 'string' })`); timestamps are `timestamptz` and used only for audit/bookkeeping. "Today" is computed on the server in `Europe/Bucharest`:
```ts
// verified 2026-12-15: 22:30Z on 2026-12-31 -> '2027-01-01' (Bucharest UTC+2), 21:30Z -> '2026-12-31'
export const todayBucharest = (now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
```

| Table | Key columns and constraints |
|-------|-----------------------------|
| `users` | `id`, `email` (unique, lower), `password_hash`, `is_active`, `created_at` |
| `companies` | `id`, `legal_name`, `entity_type` text CHECK in (`'pfa'`) (leave room to extend), `cui` text (digits, 2-13; see Open Question 1), `registration_number` text null, `caen_code` text null, address (`country` default `'RO'`, `county_code` ISO suffix e.g. `'B'`/`'CJ'`, `sector` smallint null, `city`, `street`, `street_number`, `address_details`, `postal_code`), `email`, `phone`, `fiscal_lock_date date null`, timestamps. CHECK `(sector IS NULL) OR (county_code = 'B')` and `sector BETWEEN 1 AND 6` |
| `company_members` | `user_id`, `company_id`, `role` default `'owner'`; PK (`user_id`,`company_id`) |
| `company_bank_accounts` | `id`, `company_id`, `iban` (electronic format, validated), `bank_name`, `currency` default `'RON'`, `is_default`, `archived_at`; unique (`company_id`,`iban`); partial unique (`company_id`) where `is_default` |
| `company_vat_periods` | `id`, `company_id`, `valid_from date`, `status` CHECK in (`'non_payer'`,`'payer'`), `vat_number text null` (required when `payer`: CHECK), `note`, `created_at`; **unique (`company_id`,`valid_from`)** |
| `vat_rates` (global) | `category` CHECK in (`'standard'`,`'reduced'`), `rate numeric(5,2)`, `valid_from date`, `source text`; unique (`category`,`valid_from`). Seed: standard 19.00 from 2025-01-01, 21.00 from 2025-08-01; reduced 9.00 from 2025-01-01, 11.00 from 2025-08-01 [CITED: EY tax alert 2025-1622 / Law 141/2025, 21% and single reduced 11% from 1 Aug 2025] |
| `fiscal_parameters` (global) | `key text`, `value numeric(14,2)`, `valid_from date`, `source text`; unique (`key`,`valid_from`). Seed `vat_exemption_threshold`: 300000.00 until 2025-08-31, 395000.00 from 2025-09-01 [ASSUMED: carried from PITFALLS.md/STACK.md at MEDIUM confidence; this session's search did not confirm the 395,000 lei date. Phase 5 consumes it; confirm with accountant] |
| `clients` | `id`, `company_id`, `client_type` CHECK in (`'ro_company'`,`'individual'`,`'foreign'`), `name`, `cui text null` (digits only, no `RO`), `cnp_encrypted text null`, `vat_payer boolean null` (client VAT status at lookup), `vat_payer_checked_at timestamptz null`, `registration_number text null`, `country` (ISO alpha-2, default `'RO'`), `county_code text null`, `sector smallint null`, `city`, `street`, `street_number`, `address_details`, `postal_code`, `foreign_tax_id text null`, `email`, `phone`, `anaf_verified_at timestamptz null`, `anaf_snapshot jsonb null`, `archived_at`, timestamps. CHECKs: `client_type='ro_company'` -> `cui IS NOT NULL`; `sector IS NULL OR county_code='B'`; `country='RO' AND county_code='B'` -> `sector IS NOT NULL`; `cnp_encrypted IS NULL OR client_type='individual'`. Partial unique (`company_id`,`cui`) where `cui IS NOT NULL` |
| `services` | `id`, `company_id`, `name`, `description`, `unit_code text` default `'C62'` (UN/ECE Rec. 20), `unit_price numeric(14,4)` **net**, `currency char(3)` default `'RON'`, `vat_category` CHECK in (`'standard'`,`'reduced'`,`'zero'`,`'exempt'`), `archived_at`, timestamps. CHECK `unit_price >= 0`. Partial unique (`company_id`, `lower(name)`) where `archived_at IS NULL` |
| `numbering_series` | `id`, `company_id`, `document_type` CHECK in (`'invoice'`,`'proforma'`), `prefix text` CHECK `^[A-Z0-9]{1,10}$`, `pad_width smallint` default 4 CHECK 1-10, `initial_next_number int`, `next_number int`, `archived_at`, timestamps; unique (`company_id`,`prefix`); CHECK `next_number >= initial_next_number AND initial_next_number >= 1` |
| `refresh_tokens` | see Pattern 6 |
| `audit_events` | see Pattern 7 |

Notes:
- `vat_category` values `zero`/`exempt` resolve to rate 0 without a table row; `standard`/`reduced` resolve through `vat_rates` on the supply/issue date. The API returns both `vatCategory` and `vatRateEffective` (resolved for today). Whether a non-VAT-payer company charges VAT at all is decided at issue time in Phase 2 from `company_vat_periods`, not stored on the service.
- Price is stored **net**; gross is a computed display value. This avoids back-calculation drift (PITFALLS #7). The API exposes `unitPrice` as a decimal **string**.
- ISO county codes (verified from Wikipedia ISO 3166-2:RO, 42 entries): `AB AR AG BC BH BN BT BV BR B BZ CS CL CJ CT CV DB DJ GL GR GJ HR HD IL IS IF MM MH MS NT OT PH SM SJ SB SV TR TM TL VS VL VN`. Store as a Zod enum / lookup table in `packages/contracts`. `sector` is an integer 1-6 only when `county_code = 'B'`; map to the CIUS-RO string in Phase 4 (see Assumption A4).
- Cedilla normalisation (`normalizeRoText`) applies to every free-text name/address field on input, not only ANAF data.
- Optional/discretionary: Romanian holiday table (Pitfall 4/23) is **not** required for Phase 1; defer to Phase 4 unless the planner wants the scaffold.

## API surface (recommended, `/v1`, all protected except where noted)

| Route | Notes |
|-------|-------|
| `GET /health`, `GET /ready` | public; `/ready` runs `SELECT 1` |
| `POST /auth/login`, `POST /auth/refresh` | public, rate-limited; `POST /auth/logout` and `GET /me` protected |
| `GET`/`PUT /company` | upsert profile; audit before/after |
| `GET`/`POST`/`PATCH /company/bank-accounts[/:id]`, archive via `POST .../archive` | |
| `GET /company/vat-periods`, `POST /company/vat-periods`, `PATCH`/`DELETE /company/vat-periods/:id` | guarded by `fiscal_lock_date` |
| `GET /company/vat-status?date=YYYY-MM-DD` | returns status in force or `404 no_regime_on_date` (SC1 read-back) |
| `GET /fiscal/vat-rates?date=` | resolved rates |
| `GET /anaf/company-lookup?cui=` | proposal, no writes |
| `GET /clients?q=&includeArchived=`, `POST /clients`, `GET`/`PATCH /clients/:id`, `POST /clients/:id/anaf-diff`, `POST /clients/:id/archive` | |
| `GET`/`POST`/`PATCH /services[/:id]`, `POST /services/:id/archive` | |
| `GET`/`POST`/`PATCH /series[/:id]`, `GET /series/:id/next` (preview, no allocation) | seed on `POST` |

Error shape: stable machine codes (`validation_error`, `not_found`, `conflict`, `fiscal_lock`, `anaf_unavailable`, ...) with English `message`; Romanian text is a client concern (Phase 3). CORS allow-list is empty by default (native app needs no CORS).

## Common Pitfalls

### Pitfall 1: ANAF "not found" treated as a transport error
**What goes wrong:** the lookup returns HTTP 404 with a valid JSON body for an unknown CUI; a generic `res.ok` check marks ANAF as down and the user sees "ANAF unavailable" for a mistyped CUI.
**How to avoid:** branch on status first (200 / 404 / 400 / other), parse the body in the 404 case. **Warning signs:** a test that only fakes 200 and 500.

### Pitfall 2: Cedilla diacritics stored from ANAF
**What goes wrong:** names and streets arrive as `Ş ţ`; later PDF font tests and CIUS-RO comparisons fail or the same client looks different after a manual edit. **How to avoid:** `normalizeRoText` on every text input and on mapped ANAF fields; golden test with `"BUCUREŞTI"` -> `"BUCUREȘTI"`.

### Pitfall 3: Sediu social vs domiciliu fiscal confusion
**What goes wrong:** live data shows the two differ. Mapping `date_generale.adresa` (fiscal domicile text) while parsing structure from the registered-office block yields a county/sector that does not match the displayed address. **How to avoid:** pick one block and map every address field from it; keep the raw payload.

### Pitfall 4: pnpm 12 install fails on build scripts
**What goes wrong:** `pnpm install` exits non-zero with `ERR_PNPM_IGNORED_BUILDS` (seen with `@embedded-postgres/windows-x64`, and esbuild-based tools will do the same). **How to avoid:** `allowBuilds` map committed in `pnpm-workspace.yaml` from the first scaffold task.

### Pitfall 5: `embedded-postgres` latest tag is PG 19 beta
**What goes wrong:** `npm i embedded-postgres` resolves `19.0.0-beta.20`. Production is PG 17/18. **How to avoid:** pin `18.7.0-beta.19` (the "beta" refers to the npm package line; it ships PostgreSQL 18.7 verified via `select version()`). Keep `TEST_DATABASE_URL` as an override.

### Pitfall 6: Postgres 18 image volume path
**What goes wrong:** mounting a volume at `/var/lib/postgresql/data` with the `postgres:18` image fails or does not persist, because PGDATA became `/var/lib/postgresql/18/docker` and the declared volume is `/var/lib/postgresql` [CITED: docker-library/postgres issue and docs PR #2582, via search 2026-12-15]. **How to avoid:** `volumes: - pgdata:/var/lib/postgresql` for `postgres:18`; if the plan picks `postgres:17`, mount `/var/lib/postgresql/data` instead.

### Pitfall 7: Rate limit keyed on the proxy's IP
**What goes wrong:** behind Caddy every request has the proxy's address; `@fastify/rate-limit` then throttles all clients together (or never). **How to avoid:** `Fastify({ trustProxy: true })` (the API is only reachable via Caddy because Postgres and API ports are not published), key login limits on IP plus normalised email.

### Pitfall 8: Strict refresh reuse detection vs double refresh
**What goes wrong:** the phone retries a refresh after a timeout; the second call presents an already-rotated token and the whole family is revoked. **How to avoid:** document the single-flight requirement for Phase 3; test the reuse path explicitly; decide on a grace window in the plan.

### Pitfall 9: Decimals leaking as numbers
**What goes wrong:** a Zod `z.number()` on a price, or a `Number(row.unit_price)` in a mapper, silently loses exactness. **How to avoid:** one `decimalString` Zod type in `packages/contracts` (regex `^-?\d+(\.\d{1,4})?$`), reject JSON numbers for money fields, and a test that posts `{"unitPrice": 10.5}` and expects 400.

### Pitfall 10: Seeding the counter wrongly (off-by-one)
**What goes wrong:** the owner enters SmartBill's *next* number instead of the *last issued* one, or the code stores the seed as `next_number` without +1. **How to avoid:** the field is named `lastIssuedNumber` in the contract; the response echoes `nextNumberPreview` (`"ABC 0043"`) so the owner confirms visually; unit test `seed 42 -> next 43`.

### Pitfall 11: Backup/restore only exercised on paper
**What goes wrong:** the script is written but never restored. **How to avoid:** `restore-test.sh` restores into a scratch database and compares row counts of key tables; run it as part of the Docker human checkpoint. On this machine it cannot run until Docker Desktop is installed.

## Code Examples

### Vitest global setup with real Postgres and per-file database clones
```ts
// Source: verified pattern, scratch run 2026-12-15 (embedded-postgres 18.7 + drizzle migrator + vitest 5.1.2)
// test/global-setup.ts
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';

let server: EmbeddedPostgres | undefined;
export async function setup({ provide }: { provide: (k: string, v: string) => void }) {
  const external = process.env.TEST_DATABASE_URL;          // CI / Docker override
  let adminUrl = external;
  if (!adminUrl) {
    server = new EmbeddedPostgres({ databaseDir: mkdtempSync(join(tmpdir(), 'bh-pg-')), user: 'postgres',
      password: 'pw', port: 54340, persistent: false, onLog: () => {}, onError: () => {} });
    await server.initialise(); await server.start();
    adminUrl = 'postgres://postgres:pw@127.0.0.1:54340/postgres';
  }
  const admin = new pg.Pool({ connectionString: adminUrl });
  await admin.query('CREATE DATABASE bh_template');
  const tpl = new pg.Pool({ connectionString: adminUrl.replace(/\/[^/]*$/, '/bh_template') });
  await migrate(drizzle(tpl), { migrationsFolder: './drizzle' });
  await tpl.end(); await admin.end();                       // template must have no open sessions
  provide('adminUrl', adminUrl);
}
export async function teardown() { await server?.stop(); }
// each test file: CREATE DATABASE t_<random> TEMPLATE bh_template  [ASSUMED: standard Postgres, not run this session]
```
`package.json` of the api must have `"type": "module"` to avoid Vite's CJS-config warning (observed).

### Route-auth coverage test (verifies "owner-only" for every endpoint)
```ts
// Source: recommended; relies on Fastify's onRoute hook (core API)
const routes: { method: string; url: string }[] = [];
app.addHook('onRoute', (r) => { for (const m of [r.method].flat()) routes.push({ method: m, url: r.url }); });
// after registering all modules:
const PUBLIC = new Set(['GET /health', 'GET /ready', 'POST /v1/auth/login', 'POST /v1/auth/refresh']);
for (const r of routes.filter(r => r.method !== 'HEAD' && r.method !== 'OPTIONS' && !PUBLIC.has(`${r.method} ${r.url}`))) {
  const res = await app.inject({ method: r.method as any, url: r.url.replace(/:\w+/g, '00000000-0000-0000-0000-000000000000') });
  expect(res.statusCode, `${r.method} ${r.url}`).toBe(401);
}
```
(Register the `onRoute` hook before routes, and exclude the swagger/docs routes explicitly.)

### Fastify + Zod provider wiring (verified)
```ts
// Source: fastify-type-provider-zod 7.0.0 README (unpkg) + scratch run 2026-12-15
app.setValidatorCompiler(validatorCompiler);
app.setSerializerCompiler(serializerCompiler);
await app.register(swagger, { openapi: { info: { title: 'BusinessHelper API', version: '1' } }, transform: jsonSchemaTransform });
app.setErrorHandler((err, req, reply) => {
  if (hasZodFastifySchemaValidationErrors(err)) return reply.code(400).send({ error: 'validation_error', issues: err.validation });
  throw err;
});
```

### Owner seed CLI (D-09)
`pnpm --filter @bh/api seed:owner` runs `tsx src/cli/seed-owner.ts`: reads `OWNER_EMAIL` and `OWNER_PASSWORD` from env (or prompts), refuses if any user exists (idempotent guard), hashes with argon2id, inserts `users`, a minimal `companies` row (legal name from `OWNER_COMPANY_NAME`), and `company_members(role='owner')` in one transaction, writes an audit event, and never logs the password. No signup route exists; a test asserts no `/auth/register` or `/signup` route is registered.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| ANAF VAT lookup v6/v8 field layouts in older tutorials | `PlatitorTvaRest/v9/tva` (v9 published 2025-02-04) at `webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva` | 2025-02-04 | Old blog code (`.../PlatitorTvaRest/api/v8/ws/tva`) uses different paths; use the v9 URL above |
| Standard VAT 19%, reduced 9%/5% | Standard 21%, single reduced 11% | 2025-08-01 (Law 141/2025) | Rates must be dated rows, seeded with both eras |
| pnpm 9/10 `onlyBuiltDependencies` | pnpm 12 `allowBuilds` map; install fails on unapproved scripts | pnpm 12 | Add to workspace config at scaffold |
| `docker postgres` mount `/var/lib/postgresql/data` | PG 18+: mount `/var/lib/postgresql` | PG 18 image | Compose volume path |
| pg-boss v9 default export, implicit queues | v12 named export `PgBoss`, explicit `createQueue`, `fromDrizzle` adapter | v10-v12 | Use the named import and call `createQueue` at startup |

**Deprecated/outdated:** `typescript@latest` (7.0.2) for this stack; `embedded-postgres@latest` (PG 19 beta); Drizzle `1.0.0-rc.x`.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The owner's PFA fiscal identifier (CIF) may be a 13-digit CNP rather than a 2-10 digit CUI; schema allows 2-13 digits and validates 2-10 with the CUI checksum, 13 as CNP format | Data Model | Wrong validation rejects the owner's real identifier. **Ask the user** (Open Question 1) |
| A2 | CNP check digit uses weights `279146358279`, sum mod 11, remainder 10 -> 1. Not verified this session; ship format-only (13 digits) unless a published sample passes | Don't Hand-Roll | A wrong checksum would reject valid CNPs |
| A3 | Standard VAT exemption threshold 300,000 -> 395,000 lei effective 2025-09-01 | Data Model (`fiscal_parameters` seed) | Phase 5 alerts at wrong ceiling. This session's search could not confirm the date; accountant confirmation already a STATE.md blocker |
| A4 | CIUS-RO accepts Bucharest sector as a city string; exact value format conflicts between sources ("Sector 1" in a 2021 draft vs `SECTOR1` in PITFALLS.md). Phase 1 stores integer 1-6 so either format is a Phase 4 mapping choice | Data Model | None in Phase 1 (deliberately insulated); Phase 4 must verify |
| A5 | Unit codes: `C62` ("one") and `HUR` (hour) per UN/ECE Rec. 20 are supported by Peppol/GS1 sources; `DAY`, `MON` assumed valid | Data Model | Phase 4 XML rejection if a code is not allowed |
| A6 | ANAF locality prefixes other than `Mun.` (e.g. `Oraş`, `Com.`, `Sat`) follow the same "type + name" pattern; only `Mun.` and `Sector N Mun. Bucureşti` were observed live | ANAF section | City field retains a prefix or loses a word; keep raw value in snapshot and let the user edit |
| A7 | `sediu social` is the right address block for a client's legal address, with domiciliu fiscal as fallback | ANAF section | Wrong default address on some clients; user can edit; confirm with accountant if B2B matching matters |
| A8 | Rounding mode `ROUND_HALF_UP` to 2 dp for VAT per EN 16931 totals | Don't Hand-Roll | Phase 2/4 total mismatches; Phase 1 only ships the helper with an explicit mode argument |
| A9 | `CREATE DATABASE ... TEMPLATE` for per-file test isolation works when the template has no open connections | Code Examples | Slower fallback: truncate tables between tests |
| A10 | Docker Desktop (WSL2 backend) can be installed on this Windows 10 Pro 22H2 machine | Environment Availability | D-11/D-12 cannot be verified locally; fall back to a Linux box/VPS |
| A11 | `caddy:2` and `node:24-*` image names; Caddy auto-issues an internal-CA cert for `localhost` | Deploy skeleton | Compose file needs adjustment at first run |
| A12 | PFA "Nr. Reg. Com." follows the `F40/123/2020` style; field kept as free text with no regex | Data Model | None (free text) |
| A13 | `ibantools` and `embedded-postgres` are acceptable additions outside CLAUDE.md's list | Package Legitimacy Audit | Owner may prefer an own IBAN function / Docker-only tests |
| A14 | Refresh-token strict reuse detection without a grace window | Pattern 6 | Owner logged out by a retry on a flaky phone connection; mitigated by Phase 3 single-flight |
| A15 | Encrypting client CNP at rest with AES-256-GCM using an env key is sufficient for v1 | Security Domain | GDPR exposure if the key lives next to backups; keep key separate (CLAUDE.md already requires) |

## Open Questions (RESOLVED)

1. **Is the owner's PFA identifier a CUI or a CNP?** — RESOLVED: both are accepted, so the code does not depend on the answer. `companies.fiscal_code` allows 2-13 digits (plan 01-02), `isValidFiscalCode` accepts a check-digit-valid CUI or a 13-digit CNP in format-only validation (plan 01-04, Assumption A2), and `PUT /v1/company` uses it (plan 01-06). The owner enters whichever identifier they hold.
   - What we know: PFAs are sometimes identified by the person's CNP as fiscal code; CLAUDE.md and the roadmap only say "CUI".
   - What's unclear: which one the owner has, and which one SmartBill shows.
   - Recommendation: ask the owner at plan start; until answered, accept 2-10 digits (CUI checksum) or 13 digits (format only) in `companies.cui`.
2. **Which ANAF address block should populate a client's address (sediu social vs domiciliu fiscal)?** — RESOLVED: registered office (`adresa_sediu_social`) first, fiscal domicile (`adresa_domiciliu_fiscal`) only when the registered-office block is empty, flagged with the warning `address_from_fiscal_domicile` (plan 01-07 mapper). Every field stays editable, and the client keeps the values the owner confirms (plan 01-08, D-02). The accountant can still ask for a different default later (Assumption A7).
   - What we know: they differ for some companies (live example) and both are structured.
   - What's unclear: which one the owner's accountant expects on invoices to that client.
   - Recommendation: default to `adresa_sediu_social`, fallback to `adresa_domiciliu_fiscal`, always editable.
3. **SmartBill's exact series format for seeding.** — RESOLVED (owner-supplied): the owner supplies the real prefix, pad width and last issued number at setup time through `POST /v1/series` (plan 01-09). Nothing is hard-coded or defaulted, the response previews the next number (D-06, D-07), and the seed stays editable until the first number is allocated. Collecting the three values is a go-live step, not a Phase 1 code dependency.
   - What we know: D-07 example "ABC 0042"; padding width is unknown.
   - What's unclear: the owner's real prefix, padding and last issued number.
   - Recommendation: collect these three values from the owner before the series task; the seed endpoint takes them as input, nothing is hard-coded.
4. **ANAF developer-app registration (external lead time).** — RESOLVED: plan 01-01 carries it as a non-blocking `user_setup` item that asks the owner to start the registration now. No Phase 1 task depends on it, and Phase 4 needs it before go-live.
   - What we know: STATE.md says start it now; Phase 4 cannot go live without it. It is not a code task.
   - Recommendation: include a non-blocking `checkpoint:human-action` reminder in Phase 1's plan; no Phase 1 task depends on it.
5. **Where do company profile, catalog and series screens live in v1?** — RESOLVED: until a client screen exists, the owner configures Phase 1 data through the authenticated API. The OpenAPI document is served only behind the auth hook (`GET /v1/openapi.json`, owner token required, plan 01-03), so any OpenAPI client can drive it. Whether Phase 3 adds screens for these records remains the owner's scoping call before Phase 3; no Phase 1 work depends on it.
   - What we know: STATE.md notes Phase 3 mobile scope has no screens for them.
   - What's unclear: whether the owner will configure these via the API/Swagger UI until then.
   - Recommendation: serve Swagger UI behind the auth hook (or a dev-only flag) so the owner can configure Phase 1 data without a client app; decision belongs to the owner before Phase 3.
6. **Accountant review items touching this phase.** — RESOLVED (owner-supplied): the owner supplies the first VAT status period's `validFrom` and status through `POST /v1/company/vat-periods` (plan 01-06). No period is seeded or defaulted, and a test proves this (the plan 01-06 prohibition). The numbering text (series, prefix, no yearly reset) and the unconfirmed exemption threshold (Assumption A3, seeded with a source marked unconfirmed) stay as STATE.md accountant-review items for go-live and Phase 5. They do not block Phase 1 code.
   - Numbering decision text (series, prefix, no yearly reset) and VAT-regime start date for the first period. These are STATE.md blockers; the plan should surface the first VAT period's `valid_from` as an owner-supplied value, never defaulted.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | everything | ✓ | v26.15.0 (target runtime Node 24 LTS) | Everything tested here on 26; pin `engines` to `>=24` and use `.nvmrc` 24 for parity |
| npm | bootstrap | ✓ | 11.21.3 | — |
| pnpm | workspace (CLAUDE.md) | ✗ | — | `npm i -g pnpm@12.29.0`, or `npx pnpm@12.29.0` (verified working, workspace install ran) |
| Git | commits | ✓ | present | — |
| Docker / Docker Compose | D-11 compose, D-12 backup+restore proof | ✗ | not found | No local fallback for compose. Install Docker Desktop (WSL2) [A10], or verify on a Linux VPS. Plan a `checkpoint:human-action` |
| `psql`, `pg_dump`, `pg_restore` | D-12 backup/restore | ✗ | not found; the embedded Postgres Windows package contains only `postgres`, `initdb`, `pg_ctl` (verified directory listing) | Run them inside the `postgres:18` container via `docker compose exec` |
| PostgreSQL server (local) | tests | ✗ installed, ✓ via embedded-postgres | 18.7 (npm package) | `TEST_DATABASE_URL` pointing at any Postgres 17/18 |
| Internet to `webservicesp.anaf.ro` | live smoke of lookup | ✓ | HTTP 200/404/400 observed | Fixture-based tests are the default; live test behind `ANAF_LIVE=1` |
| RAM | tests | ✓ | ~16 GB | — |

**Missing dependencies with no fallback:** Docker (blocks verifying D-11/D-12 locally; code and scripts can still be written and reviewed).
**Missing dependencies with fallback:** pnpm (install), Postgres (embedded-postgres), `pg_dump` (container).

## Validation Architecture

> `workflow.nyquist_validation` is `true` in `.planning/config.json`.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 5.1.2 (verified runs on Node 26 with `globalSetup`) |
| Config file | `apps/api/vitest.config.ts` and `packages/fiscal/vitest.config.ts` (none exist: Wave 0) |
| Quick run command | `pnpm --filter @bh/fiscal test` (pure, under 5 s) |
| Full suite command | `pnpm -r test` (api suite starts embedded Postgres 18.7, about 7 s startup) |
| DB under test | real Postgres via `embedded-postgres`; override with `TEST_DATABASE_URL` |

### Phase Requirements -> Test Map

| Req / Criterion | Behavior | Test Type | Automated Command | File Exists? |
|-----------------|----------|-----------|-------------------|-------------|
| BASE-02 / SC1 | Company profile upsert + read back; IBAN and CUI validated; bad IBAN rejected | integration | `pnpm --filter @bh/api test company` | ❌ Wave 0 |
| BASE-02 / SC1 | `vatStatusOn(date)`: day before first period -> none; on `valid_from` -> new regime; day before next period -> previous regime; boundary 2026-12-31/2027-01-01 | unit + integration | `pnpm --filter @bh/fiscal test vat-resolve` and `pnpm --filter @bh/api test vat-periods` | ❌ Wave 0 |
| BASE-02 | Duplicate `valid_from` rejected by DB (23505); payer period requires `vat_number` (CHECK) | integration | `pnpm --filter @bh/api test vat-periods` | ❌ Wave 0 |
| BASE-02 | `fiscal_lock_date` blocks edit/delete/insert at or before the lock date; later insert allowed | integration | `pnpm --filter @bh/api test vat-lock` | ❌ Wave 0 |
| Foundation | VAT rate resolution: 2025-07-31 -> 19/9, 2025-08-01 -> 21/11 | unit | `pnpm --filter @bh/fiscal test vat-rates` | ❌ Wave 0 |
| BASE-03 / SC2 | Client create for each type; county ISO code enum; sector required iff county `B`; sector rejected otherwise (API and DB CHECK) | integration | `pnpm --filter @bh/api test clients` | ❌ Wave 0 |
| BASE-03 / SC2 | ANAF mapper from recorded fixtures (Bucharest sector, Cluj, Bacău), cedilla -> comma-below, 404 -> `not_found`, 5xx/timeout -> `unavailable`, 400 -> `invalid_input` | unit | `pnpm --filter @bh/api test anaf-lookup` | ❌ Wave 0 |
| BASE-03 / SC2 | CUI checksum: the 4 valid + 2 invalid values above; `RO` prefix and spaces normalised | unit | `pnpm --filter @bh/fiscal test cui` | ❌ Wave 0 |
| BASE-03 / D-02 | `anaf-diff` returns changes and writes nothing (row unchanged, no audit event); apply via PATCH sets `anaf_verified_at` | integration | `pnpm --filter @bh/api test clients-anaf-diff` | ❌ Wave 0 |
| BASE-03 / D-03 | Save with ANAF down: client persisted with `anafVerified=false` and warning field in response | integration | `pnpm --filter @bh/api test clients-manual` | ❌ Wave 0 |
| BASE-03 | CNP stored encrypted (ciphertext != plaintext; round-trips); never appears in logs or audit payload | integration | `pnpm --filter @bh/api test client-cnp` | ❌ Wave 0 |
| BASE-04 / SC3 | Service CRUD; `unitPrice` `'10.5000'` round-trips exactly; JSON number rejected (400); archive hides from default list; duplicate active name rejected | integration | `pnpm --filter @bh/api test services` | ❌ Wave 0 |
| BASE-04 | Service VAT category resolves to the right rate on a given date | unit | `pnpm --filter @bh/fiscal test vat-rates` | ❌ Wave 0 |
| BASE-05 / SC4 | Seed `lastIssuedNumber=42` -> `nextNumberPreview "ABC 0043"`; seed editable before first allocation, rejected after | integration | `pnpm --filter @bh/api test series` | ❌ Wave 0 |
| BASE-05 | 20 concurrent `allocateNumber` transactions yield 20 consecutive unique numbers; a rolled-back allocation burns nothing | integration (concurrency) | `pnpm --filter @bh/api test numbering-concurrency` | ❌ Wave 0 |
| BASE-05 | `formatNumber('ABC', 4, 42)` = `ABC 0042`; overflow `10000` -> `ABC 10000` | unit | `pnpm --filter @bh/fiscal test number-format` | ❌ Wave 0 |
| Foundation / D-09 | No signup route exists; owner seed CLI creates exactly one user and refuses a second run | integration | `pnpm --filter @bh/api test seed-owner` | ❌ Wave 0 |
| Foundation / D-10 | Login success/failure, access token exp = 15 min, refresh rotation, reuse revokes family, expired refresh rejected | integration | `pnpm --filter @bh/api test auth` | ❌ Wave 0 |
| Foundation | Every registered route except the public allow-list returns 401 without a token | integration | `pnpm --filter @bh/api test route-auth` | ❌ Wave 0 |
| Foundation | Login rate limit returns 429 after N attempts | integration | `pnpm --filter @bh/api test auth-rate-limit` | ❌ Wave 0 |
| Foundation | `audit_events` UPDATE/DELETE/TRUNCATE raise; master-data mutations write an audit row in the same transaction (rollback removes it) | integration | `pnpm --filter @bh/api test audit` | ❌ Wave 0 |
| Foundation | Transactional enqueue: rollback -> 0 jobs, commit -> 1 job; worker executes `system.ping`; cron registered | integration | `pnpm --filter @bh/api test jobs` | ❌ Wave 0 |
| Foundation | Schema invariant test: every public table is allow-listed or has `company_id NOT NULL`; no `float`/`real`/`double precision` columns | integration | `pnpm --filter @bh/api test schema-invariants` | ❌ Wave 0 |
| Foundation | Fresh-database migration applies cleanly end to end | integration | covered by the global setup migrate step | ❌ Wave 0 |
| Foundation / money | `Money` helper: `0.1+0.2`, half-up rounding, no `number` input accepted | unit | `pnpm --filter @bh/fiscal test money` | ❌ Wave 0 |
| D-11 | `docker compose up` brings up api + postgres + caddy and `GET /health` returns 200 through Caddy | manual (human checkpoint) | `docker compose -f deploy/docker-compose.yml up -d && curl -k https://localhost/health` | manual: Docker absent here |
| D-12 | `backup.sh` produces a dump; `restore-test.sh` restores into a scratch DB and key-table row counts match | manual (human checkpoint) | `bash deploy/scripts/backup.sh && bash deploy/scripts/restore-test.sh` | manual: Docker absent here |
| (optional) | Live ANAF smoke for CUI 14399840 | manual / opt-in | `ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `pnpm --filter @bh/fiscal test` plus the single api test file touched.
- **Per wave merge:** `pnpm -r test` and `pnpm -r typecheck` and `pnpm -r lint`.
- **Phase gate:** full suite green plus the two manual Docker checks signed off before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] Root `package.json`, `pnpm-workspace.yaml` (with `allowBuilds`), `tsconfig.base.json`, ESLint config
- [ ] `apps/api/vitest.config.ts`, `apps/api/test/global-setup.ts` (embedded Postgres + template DB), `test/helpers/{db,app,fixtures}.ts`
- [ ] `packages/fiscal/vitest.config.ts` and the pure test files above
- [ ] Recorded ANAF fixtures from the three live responses captured this session (public companies: CUI 14399840 Bucharest, 5022670 Cluj, 2816464 Bacău) plus the 404 and 400 bodies, stored under `apps/api/test/fixtures/anaf/`
- [ ] Framework install: `pnpm add -D vitest@5.1.2 embedded-postgres@18.7.0-beta.19 ...` (see Installation)

## Security Domain

> `security_enforcement` is enabled (ASVS level 1, block on `high`).

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | argon2id (`@node-rs/argon2`), no signup route, generic login error, constant-time-ish path for unknown email (verify against a dummy hash), per-route rate limit |
| V3 Session Management | yes | 15-min access JWT (jose, pinned alg/iss/aud), 30-day opaque refresh token stored hashed, rotation + family revocation, logout revokes family |
| V4 Access Control | yes | Global auth hook on the protected scope, `CompanyContext` from JWT + membership lookup, every repository query scoped by `company_id`, route-auth coverage test |
| V5 Input Validation | yes | Zod schemas on every route (`.strict()` on bodies to block mass-assignment), decimal strings, bounded string lengths, `bodyLimit` set low (e.g. 100 KB) |
| V6 Cryptography | yes | `node:crypto` AES-256-GCM for client CNP, random IV, key from env (`DATA_ENCRYPTION_KEY`, 32 bytes base64), key stored apart from DB backups; no custom primitives |
| V7 Error handling / logging | yes | pino `redact` for `authorization`, `password`, `refreshToken`, `cnp`; no request-body logging; error handler hides stack in production |
| V8 Data protection | yes | minimise CNP (optional), encrypt it; IBAN is business data, not logged in payload dumps |
| V9 Communications | yes | Caddy TLS, `helmet`, API port not published, Postgres port not published |
| V13 API | yes | OpenAPI from Zod, versioned `/v1`, CORS allow-list empty by default |

### Known Threat Patterns for Fastify + Postgres + ANAF client

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Credential brute force on `/auth/login` | Spoofing | `@fastify/rate-limit` keyed on IP+email, argon2id cost, generic error text |
| Refresh-token theft/replay | Spoofing / Elevation | Hash at rest, rotation, reuse detection revokes family, 30-day expiry, purge job |
| JWT algorithm confusion / forged token | Spoofing | `jwtVerify(..., { algorithms: ['HS256'], issuer, audience })`, 32-byte+ secret from env, fail boot if short |
| IDOR across companies | Information disclosure | `company_id` in every query + composite unique constraints; test with a second company row |
| Mass assignment | Tampering | Zod `.strict()` request schemas separate from DB row types |
| SQL injection | Tampering | Drizzle parameterised queries only; no string-built SQL except static migration files |
| Malicious/oversized ANAF response | Tampering / DoS | Zod-parse, length caps, 8 s timeout, no HTML rendering of ANAF text, store raw JSON only as `jsonb` |
| Audit tampering | Repudiation | `BEFORE UPDATE OR DELETE` and `BEFORE TRUNCATE` triggers on `audit_events` |
| Secrets in repo / compose | Information disclosure | `.env` git-ignored, `.env.example` only; compose reads `env_file`; `JWT_SECRET`/`DATA_ENCRYPTION_KEY` never defaulted |
| Rate limiter bypass via spoofed `X-Forwarded-For` | Spoofing | `trustProxy` only because API is reachable solely through Caddy; confirm no published API port |
| Sensitive data in logs | Information disclosure | pino redaction list + a test that logs a login and greps output for the password |

## Sources

### Primary (HIGH confidence)
- Live calls to `https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva` on 2026-12-15 (200, 404, 400 cases; CUIs 14399840, 5022670, 2816464, 99999999, `"abc"`)
- Scratch-workspace executions on this machine 2026-12-15: embedded-postgres 18.7 (btree_gist, exclusion constraint 23P01), pg-boss 12.42.1 (start/createQueue/work/send/schedule, `fromDrizzle` rollback test), 20-way numbering concurrency, drizzle-kit 0.31.11 `generate` + `--custom`, drizzle migrator, Fastify 5.12.9 + fastify-type-provider-zod 7.0.0 + @fastify/swagger + @fastify/rate-limit, jose 6.3.1, @node-rs/argon2 2.2.2, decimal.js, vitest 5.1.2 globalSetup, ibantools 4.5.4, pnpm 12.29.0 workspace install and `allowBuilds`
- npm registry (`npm view`) for every version listed, 2026-12-15
- `https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_sincron.html` (official: v9 URL, 04.02.2025, instructions link)
- `https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/doc_WS_V9.txt` (official instructions: request format, 100 CUIs, 1 req/s, response sections)
- `https://unpkg.com/fastify-type-provider-zod@7.0.0/README.md`
- `https://pgboss.io/api/adapters`, `/api/jobs`, `/api/constructor` (pg-boss 12.42.1 docs)
- `https://en.wikipedia.org/wiki/ISO_3166-2:RO` (42 county codes)
- Project files read in full: `.planning/phases/01-foundation-master-data/01-CONTEXT.md`, `REQUIREMENTS.md`, `STATE.md`, `ROADMAP.md` (Phase 1), `research/PITFALLS.md`, `research/ARCHITECTURE.md`, `.claude/CLAUDE.md` (stack)

### Secondary (MEDIUM confidence)
- `https://anafpy.readthedocs.io/en/latest/anaf-reference/public/api/` (community reference; its "live divergences" matched our live probes: no wrapper, `data_inreg_Reg_RO_e_Factura` present)
- `https://globaltaxnews.ey.com/news/2025-1622`, `https://www.ey.com/en_ro/technical/tax-alerts/ey-tax-alert-10-july-2025` (Law 141/2025: 21% and single reduced 11% from 2025-08-01)
- docker-library/postgres issue #1370 and docs PR #2582 (PG 18 image PGDATA/volume change), via web search
- `https://docs.peppol.eu/poacc/billing/3.0/syntax/ubl-invoice/cac-InvoiceLine/cbc-InvoicedQuantity/unitCode` and GS1 EANCOM code list (BT-130, C62, HUR) via web search
- stdnum / community descriptions of the CUI check-digit algorithm (confirmed empirically against real CUIs)
- `https://github.com/leinelissen/embedded-postgres` README (versions, API; no mention of contrib, but btree_gist was verified by execution)

### Tertiary (LOW confidence)
- BR-RO-100 sector rule text from a 2021 draft specification (conflicting sector string format; not relied on, see A4)
- Threshold 395,000 lei effective 2025-09-01 (carried from project research, not re-confirmed this session; see A3)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH. Each library installed and run this session; versions from the registry.
- ANAF lookup contract: HIGH for the three observed cases and field names; MEDIUM for address-block choice and locality prefixes beyond `Mun.`.
- Architecture / data model: HIGH on the patterns (verified behaviours), MEDIUM on column-level details that are the planner's call.
- Fiscal seeds: MEDIUM (VAT rates cited; threshold carried forward and flagged).
- Deploy skeleton: MEDIUM. Compose/Caddy/backup content could not be executed here (no Docker).
- Pitfalls: HIGH for those reproduced this session (pnpm builds, 404 semantics, cedilla, embedded-postgres tag), MEDIUM otherwise.

**Research date:** 2026-12-15
**Valid until:** 2027-01-14 (stack fast-moving: pg-boss and fastify published in the last week; ANAF v9 contract stable but undocumented divergences possible)
