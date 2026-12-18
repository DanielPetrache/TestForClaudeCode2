---
phase: "1"
slug: "foundation-master-data"
status: verified
# threats_open = count of OPEN threats at or above workflow.security_block_on severity (the blocking gate)
threats_open: 0
asvs_level: 1
created: "2026-12-18"
---

# Phase 1 — Security

> Per-phase security contract: threat register, accepted risks, and audit trail.

---

## Trust Boundaries

| Boundary | Description | Data Crossing |
|----------|-------------|---------------|
| API -> ANAF lookup port | Outbound identifier; untrusted proposal data comes back | see plan threat models |
| API -> PostgreSQL | Parameterised queries only | see plan threat models |
| API -> PostgreSQL | Parameterised queries only; membership lookup on every protected request | see plan threat models |
| API -> audit_events | Append-only record that must survive application bugs | see plan threat models |
| API -> company-scoped rows | Every read/write must stay inside ctx.companyId | see plan threat models |
| API -> pg-boss tables | Internal queue in the same database | see plan threat models |
| API -> webservicesp.anaf.ro | Third-party public service; its responses are untrusted input | see plan threat models |
| Backup key file -> backup and restore scripts | Separate secret that unlocks every backup; must never travel with the dumps | see plan threat models |
| Caddy -> api:3000 | Trusted hop; the API trusts X-Forwarded-For only because nothing else can reach it | see plan threat models |
| Database at rest / backups | CNP ciphertext must stay useless without the key | see plan threat models |
| Developer machine / repo -> secrets | JWT secret and encryption key must never enter git | see plan threat models |
| HTTP client -> Fastify | Untrusted requests (login credentials, bearer tokens, JSON bodies) | see plan threat models |
| HTTP client -> Fastify | Untrusted requests reach the public /health and /ready routes | see plan threat models |
| Host filesystem -> backups and deploy/.env | Personal and fiscal data at rest; secrets | see plan threat models |
| Internet -> Caddy (80/443) | The only published entry point | see plan threat models |
| Mobile/HTTP client -> /v1/auth/refresh, /v1/auth/logout | Long-lived bearer secret (refresh token) crosses here | see plan threat models |
| Owner client -> /v1/anaf/company-lookup | Authenticated input that becomes an outbound request | see plan threat models |
| Owner client -> /v1/clients* | Authenticated input that becomes client master data and personal data (CNP) | see plan threat models |
| Owner client -> /v1/company* and /v1/fiscal/* | Authenticated but untrusted input that becomes fiscal master data | see plan threat models |
| Owner client -> /v1/services*, /v1/series* | Authenticated input that becomes catalog prices and fiscal numbering state | see plan threat models |
| Phase 2 issue transaction -> allocateNumber | Internal caller that must hold the row lock until commit | see plan threat models |
| Untrusted request values -> validators | Every master-data input passes through these contracts and validators before it reaches the database | see plan threat models |
| npm registry -> developer machine / CI | Third-party code enters the repository and runs install scripts (argon2 and embedded-postgres platform binaries) | see plan threat models |

---

## Threat Register

Built from the `<threat_model>` blocks of plans 01-01 to 01-10 (register authored at plan time). 53 distinct threats; mitigations verified against the implementation at HEAD 59ed6c5 by gsd-security-auditor (file:line evidence per threat in the audit verdict; 20 security-relevant API test files, 275 tests, passed during the audit).

| Threat ID | Category | Component | Severity | Disposition | Mitigation | Status |
|-----------|----------|-----------|----------|-------------|------------|--------|
| T-1-SC | Tampering | npm installs (pnpm 12) and the gpg tool | high | mitigate | Package-legitimacy gate: both tasks in this plan are `gate="blocking-human"` checkpoints before the first install; exact versions pinned; pnpm 12 `allowBuilds` (plan 01-02) lists by name the only packages allowed to run install scripts; the gpg tool used … | closed |
| T-1-01 | Spoofing | package names (typosquats, e.g. a lookalike of drizzle-orm or pg-boss) | high | mitigate | Owner checks each name and repository link on npmjs.com in Task 1 and Task 2; plan 01-02 installs only the approved list and commits the lockfile | closed |
| T-1-02 | Spoofing | POST /v1/auth/login | high | mitigate | @fastify/rate-limit 5/min keyed on IP + lower-cased email (preHandler hook); argon2id hashing; test asserts 429 on the sixth attempt | closed |
| T-1-03 | Spoofing | platform/auth/jwt.ts | high | mitigate | jwtVerify pins algorithms ['HS256'], issuer and audience; JWT_SECRET >= 32 bytes enforced by loadConfig; tests reject alg none, foreign secret and expired tokens | closed |
| T-1-04 | Elevation of Privilege | protected /v1 scope | high | mitigate | authPlugin onRequest hook plus membership lookup on every request; route-auth.test.ts asserts 401 for every non-allow-listed route | closed |
| T-1-05 | Spoofing | account creation | high | mitigate | No signup route (route-auth test asserts none); the only account path is the server-side seed CLI that refuses when a user exists | closed |
| T-1-06 | Information Disclosure | .env / secrets | high | mitigate | .gitignore excludes .env and deploy/.env; .env.example holds empty values; loadConfig never defaults JWT_SECRET or DATA_ENCRYPTION_KEY and never echoes invalid values | closed |
| T-1-07 | Information Disclosure | pino logs | medium | mitigate | redact paths for authorization, password, refreshToken, accessToken, cnp (configured in 01-02 buildApp); log-redaction.test.ts | closed |
| T-1-08 | Information Disclosure | login responses/timing | medium | mitigate | identical invalid_credentials body; dummyVerify on unknown email | closed |
| T-1-09 | Tampering | request bodies | medium | mitigate | Zod `.strict()` request schemas (mass assignment) and Drizzle parameterised queries | closed |
| T-1-10 | Denial of Service | body parsing | low | mitigate | bodyLimit 102400 bytes in buildApp | closed |
| T-1-11 | Spoofing | X-Forwarded-For vs rate limit | medium | mitigate | TRUST_PROXY defaults false; only the compose stack (01-10) enables it where the API is reachable solely through Caddy | closed |
| T-1-12 | Tampering | money values (prices, VAT) | high | mitigate | decimal strings only (unitPriceString/decimalString reject JSON numbers); decimal.js with ROUND_HALF_UP; parseFloat banned by ESLint | closed |
| T-1-13 | Tampering | identifiers (CUI, VAT number, IBAN) | medium | mitigate | check-digit (CUI) and mod-97 (IBAN) validation before persistence; normalisation to one canonical form | closed |
| T-1-14 | Spoofing | look-alike names (cedilla vs comma-below) | low | mitigate | normalizeRoText and roNameKey give one canonical form, so duplicate checks cannot be bypassed with cedilla variants | closed |
| T-1-15 | Spoofing | refresh-token replay | high | mitigate | rotation on every use; reuse of a rotated token revokes the whole family and is audited; 30-day expiry; purge cron | closed |
| T-1-16 | Information Disclosure | refresh_tokens table / backups | high | mitigate | only SHA-256 hashes stored; test asserts no column equals the raw token | closed |
| T-1-17 | Repudiation | audit_events | high | mitigate | BEFORE UPDATE/DELETE and BEFORE TRUNCATE triggers raise 'audit_events is append-only'; audit row written in the same transaction as the change | closed |
| T-1-18 | Information Disclosure | audit payloads | medium | mitigate | recordAudit rejects forbidden keys (password, tokens, cnp) at any depth; callers build payloads with pickFields allow-lists | closed |
| T-1-19 | Tampering | side-effect jobs for rolled-back work | medium | mitigate | enqueue only through fromDrizzle(tx) inside the business transaction; rollback test | closed |
| T-1-20 | Denial of Service | POST /v1/auth/refresh | medium | mitigate | rate limit 30/min per IP; constant-cost hash lookup | closed |
| T-1-21 | Elevation of Privilege | pgboss schema | low | accept | same database role as the API by design (single-owner app); no external path enqueues jobs; revisit if multi-user | closed (accepted) |
| T-1-22 | Information Disclosure | company-scoped rows (periods, bank accounts) | high | mitigate | every query filters by ctx.companyId from the verified JWT + membership; cross-tenant tests expect 404 | closed |
| T-1-23 | Tampering | VAT history used by issued invoices | high | mitigate | fiscal_lock_date guard under a company-row lock rejects insert/edit/delete at or before the lock date (409 fiscal_lock); audit row for every period change | closed |
| T-1-24 | Elevation of Privilege | mass assignment of fiscalLockDate / entityType | high | mitigate | strict PutCompanyRequest has no fiscalLockDate or entityType fields; test proves 400 and unchanged row | closed |
| T-1-25 | Tampering | invalid IBAN / VAT number / fiscal code | medium | mitigate | isValidIban, isValidVatNumber, isValidFiscalCode before persistence; DB CHECK for payer => vat_number | closed |
| T-1-26 | Tampering | mapper.ts (ANAF response) | high | mitigate | lenient Zod parse, 256 KB body cap, per-field code-point caps that reject instead of truncating, normalizeRoText, CUI echo check, raw kept only server-side | closed |
| T-1-27 | Denial of Service | http-adapter.ts | medium | mitigate | AbortSignal.timeout(8000), errors mapped to 'unavailable' so the owner can save manually (D-03) | closed |
| T-1-28 | Denial of Service | ANAF quota (1 req/s, overload is penalised) | high | mitigate | 1100 ms serialised throttle, queue cap 5 ('busy'), route rate limit 30/min per user, 10-minute positive cache | closed |
| T-1-29 | Information Disclosure | outbound request | high | mitigate | only check-digit-valid 2-10 digit CUIs leave the API (13-digit CNP rejected before the port); tests prove zero calls; logs carry cui/status only | closed |
| T-1-30 | Spoofing | adapter URL | medium | mitigate | URL from config only, https: required at construction, no user-controlled host or path | closed |
| T-1-31 | Repudiation | stale proposals | low | accept | the response is a proposal only; 01-08 records checkedAt and the raw snapshot when the owner applies it | closed (accepted) |
| T-1-32 | Information Disclosure | clients.cnp_encrypted, logs, audit, responses | high | mitigate | AES-256-GCM with per-row aad, key only in env (DATA_ENCRYPTION_KEY), pino redaction of body.cnp (01-02), recordAudit forbidden keys (01-05), responses expose hasCnp and last-four mask only; tests check row, payload, logs and response | closed |
| T-1-33 | Information Disclosure | cross-company access by id | high | mitigate | every query filters by ctx.companyId; second-tenant tests expect 404 on read, patch, archive, restore and diff | closed |
| T-1-34 | Tampering | ANAF proposal overwriting owner data | high | mitigate | anaf-diff has no write path; PATCH applies only fields present; verification fields set only from a server-side found result; tests prove byte-identical rows after diff | closed |
| T-1-35 | Tampering | SQL wildcard / injection in search | medium | mitigate | Drizzle parameterised queries; q escapes backslash, percent, underscore with an explicit ESCAPE clause; test with q='%' | closed |
| T-1-36 | Tampering | invalid master data bypassing the API | medium | mitigate | DB CHECK constraints mirror the Zod rules (type, cui, cnp, county/sector, foreign country) and a test inserts invalid rows directly | closed |
| T-1-37 | Tampering | numbering_series counter | high | mitigate | no endpoint writes next_number; PATCH guarded by next_number = initial_next_number in the same UPDATE; DB CHECK next_number >= initial_next_number; audit row per change | closed |
| T-1-38 | Tampering | number allocation under concurrency | high | mitigate | single UPDATE ... RETURNING on the caller's transaction (row lock), no sequence; 20-way concurrency and rollback tests | closed |
| T-1-39 | Tampering | unit_price precision | medium | mitigate | unitPriceString regex rejects more than 4 decimals, negatives, exponents and JSON numbers; NUMERIC(14,4) column; DB CHECK >= 0 | closed |
| T-1-40 | Information Disclosure | cross-company services and series | high | mitigate | every query and allocateNumber filter by ctx.companyId; second-tenant tests expect 404 | closed |
| T-1-41 | Information Disclosure | migrate-live connection string and dev data | low | mitigate | connection string never printed; apps/api/.data/ ignored by git | closed |
| T-1-42 | Information Disclosure | secrets (deploy/.env, image) | high | mitigate | required `:?` variables, .dockerignore keeps every .env out of the image, .gitignore covers deploy/.env and .env.*, runbook chmod 600, smoke secrets generated per run and deleted | closed |
| T-1-43 | Elevation of Privilege | api container | medium | mitigate | runs as non-root `node`, no Docker socket or host mounts, production dependencies only | closed |
| T-1-44 | Information Disclosure | Postgres and API network exposure | high | mitigate | only caddy has a ports key (gated by the Task 1 check); postgres and api live on the compose network | closed |
| T-1-45 | Spoofing | client IP for rate limits | medium | mitigate | TRUST_PROXY true only in this stack; Caddy without trusted_proxies replaces client-supplied X-Forwarded-For | closed |
| T-1-46 | Information Disclosure | backup files | high | mitigate | every dump is gpg-encrypted as it is written (T-1-49), umask 077, the backup directory is git-ignored, CNPs inside are additionally ciphertext, refresh tokens are hashes, and both DATA_ENCRYPTION_KEY and the backup key stay away from the backup destination | closed |
| T-1-47 | Repudiation | unrecoverable legal records | high | mitigate | restore-test.sh proves every public table's row count after restore; smoke requires RESTORE OK | closed |
| T-1-48 | Tampering | base images | medium | mitigate | official node:24, postgres:18 and caddy:2 images; frozen pnpm lockfile; runbook recommends pinning digests on the VPS | closed |
| T-1-49 | Information Disclosure | dump files at rest (local now, off-site later) | medium | mitigate | Owner decision 2026-12-15: backup.sh pipes pg_dump straight into `gpg --symmetric --cipher-algo AES256`, so only .dump.gpg files exist; it refuses to run without the key file and never falls back to plaintext; the PGDMP magic check stops a plaintext file … | closed |
| T-1-50 | Tampering | encrypted dump integrity (restoring a modified or truncated backup) | medium | mitigate | gpg's integrity check (MDC) makes decryption of a modified file, or with a wrong key, exit non-zero; restore-test.sh runs under pipefail and stops with DECRYPT FAILED before creating the scratch database; backup.sh writes a .partial file and renames it … | closed |
| T-1-51 | Denial of Service | loss of the backup key (every backup unreadable) | high | mitigate | README requires a second copy of the key in the owner's password manager, kept apart from the backups and from deploy/.env, and keeping old keys until their backups expire; backup.sh refuses to run without the key instead of generating one silently; every … | closed |
| T-1-52 | Information Disclosure | passphrase and plaintext during backup and restore | medium | mitigate | the passphrase is passed only through --passphrase-file (never argv, environment or output); --no-symkey-cache and a throwaway GNUPGHOME whose agent is killed and directory removed by the trap; the plaintext dump exists on the host only as a pipe and, … | closed |

*Status: open · closed · open — below high threshold (non-blocking)*
*Severity: critical > high > medium > low — only open threats at or above workflow.security_block_on count toward threats_open*
*Disposition: mitigate (implementation required) · accept (documented risk) · transfer (third-party)*

---

## Accepted Risks Log

| Risk ID | Threat Ref | Rationale | Accepted By | Date |
|---------|------------|-----------|-------------|------|
| AR-1-01 | T-1-21 | pg-boss uses the same database role as the API by design (single-owner app); no external path enqueues jobs (`enqueue` has no route callers). Revisit if the product becomes multi-user. | plan 01-05 threat model (planned acceptance) | 2026-12-15 |
| AR-1-02 | T-1-31 | An ANAF lookup result is only a proposal; when the owner applies it the server stores anafVerifiedAt, vatPayerCheckedAt and the raw anafSnapshot, so staleness is visible and attributable. | plan 01-07 threat model (planned acceptance) | 2026-12-15 |

*Accepted risks do not resurface in future audit runs.*

---

## Audit Observations (informational, non-blocking)

1. **T-1-28:** the 30/min per-user route limit exists only on `GET /v1/anaf/company-lookup`. `POST /v1/clients` and `PATCH /v1/clients/:id` (with `anafVerified`) and `POST /v1/clients/:id/anaf-diff` also reach ANAF without a route-level limit; the ANAF quota stays protected by the shared process-wide adapter (1100 ms throttle, queue cap, positive cache).
2. **T-1-51:** code and runbook controls are in place; the end-of-phase owner check (create the real backup key, store the second copy in the password manager, run backup + restore) is still pending and belongs to UAT before the real deploy.
3. **T-1-SC:** root `@types/node` 24.x and `typescript ~6.0.3` are ranges (approved as written in 01-01); the committed lockfile freezes them at 24.19.5 and 6.0.3.

---

## Security Audit Trail

| Audit Date | Threats Total | Closed | Open | Run By |
|------------|---------------|--------|------|--------|
| 2026-12-18 | 53 | 53 | 0 | gsd-security-auditor (opus), ASVS L1, block_on high |

---

## Sign-Off

- [x] All threats have a disposition (mitigate / accept / transfer)
- [x] Accepted risks documented in Accepted Risks Log
- [x] `threats_open: 0` confirmed
- [x] `status: verified` set in frontmatter

**Approval:** verified 2026-12-18
