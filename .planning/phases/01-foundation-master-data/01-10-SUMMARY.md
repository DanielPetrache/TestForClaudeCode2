---
phase: 01-foundation-master-data
plan: 10
subsystem: infra
tags: [docker-compose, caddy, postgres, gnupg, backup, restore, smoke, deploy]

requires:
  - phase: 01-foundation-master-data
    provides: "01-01 gpg approval; 01-02 config and TRUST_PROXY; 01-03 seed:owner and login; 01-05 job runner in main.ts; 01-08 DATA_ENCRYPTION_KEY; 01-09 migrations 0000-0009"
provides:
  - "deploy/docker-compose.yml: caddy + api + postgres, only caddy publishes ports, required-secret guards"
  - "deploy/Dockerfile: non-root Node 24 image running the API through tsx, migrations before listen"
  - "deploy/scripts/backup.sh: pg_dump -Fc streamed into gpg --symmetric AES-256, key guard, .partial then verified rename"
  - "deploy/scripts/restore-test.sh: gpg --decrypt, scratch-database restore, per-table row-count comparison"
  - "deploy/scripts/smoke-compose.sh: unattended end-to-end proof, writes deploy/smoke-result.log only on success"
  - "deploy/README.md: local run, VPS runbook, backup key creation and storage, encrypted backup and restore procedure"
affects: [phase-04-efactura, real-deploy]

# Actuals (#2632): chars/4 over the realized diff (36144 chars)
actuals:
  tokens: 9000
  tasks: 3
  commits: 3

tech-stack:
  added: []
  patterns:
    - "Backup encryption by streaming: pg_dump output goes through a pipe into gpg, so no plaintext dump exists on the host"
    - "Key guard before any Docker call: the backup key must be outside the repository and the backup directory"
    - "Smoke result record written only after every step passed, deleted first, git-ignored"

key-files:
  created:
    - deploy/Dockerfile
    - .dockerignore
    - deploy/docker-compose.yml
    - deploy/Caddyfile
    - deploy/.env.example
    - deploy/.gitattributes
    - deploy/scripts/backup.sh
    - deploy/scripts/restore-test.sh
    - deploy/scripts/smoke-compose.sh
    - deploy/README.md
  modified: []

key-decisions:
  - "The seed-owner step runs node --import tsx src/cli/seed-owner.ts in the api container with the values piped over stdin, so the password is on no command line"
  - "backup.sh verifies the finished file by decrypting it into a umask-077 file in the container and running pg_restore --list there (a piped pg_restore --list could exit early and make gpg fail on SIGPIPE)"
  - "The smoke accepts a rejection only when restore-test.sh reports DECRYPT FAILED, so an unrelated failure cannot pass as a refused backup"
  - "The smoke's HTTPS client is node fetch with certificate verification off, used for the throwaway smoke stack only"

patterns-established:
  - "Container paths appear only inside sh -c strings so Git Bash path conversion never rewrites them; host paths are converted normally"

requirements-completed: [BASE-02, BASE-03, BASE-04, BASE-05]

coverage:
  - id: D1
    description: "docker compose starts exactly caddy, api and postgres; GET /health through Caddy over HTTPS returns 200; the api applies all migrations before listening; a seeded owner logs in through Caddy and reads GET /v1/company"
    verification:
      - kind: e2e
        ref: "bash deploy/scripts/smoke-compose.sh (login 200, GET /v1/company 200, SMOKE OK)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Only Caddy publishes ports; the stack refuses to start without POSTGRES_PASSWORD, JWT_SECRET or DATA_ENCRYPTION_KEY; the image runs as the non-root node user"
    verification:
      - kind: other
        ref: "Task 1 static checks (one ports: key, :? guards, USER node)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Every backup is a gpg-encrypted .dump.gpg written owner-only, with no plaintext dump or .partial left; the key must live outside the repository and the backup directory"
    verification:
      - kind: e2e
        ref: "deploy/smoke-result.log: ENCRYPTED OK"
        status: pass
      - kind: other
        ref: "Task 1 key-guard runs (exit 1 before any Docker call)"
        status: pass
    human_judgment: false
  - id: D4
    description: "A tampered backup and a backup opened with the wrong key are refused with DECRYPT FAILED before anything is restored"
    verification:
      - kind: e2e
        ref: "deploy/smoke-result.log: TAMPER REJECTED"
        status: pass
    human_judgment: false
  - id: D5
    description: "The encrypted backup decrypts and restores into a scratch database with every public table's row count equal to the source"
    verification:
      - kind: e2e
        ref: "deploy/smoke-result.log: RESTORE OK tables=12"
        status: pass
    human_judgment: false
  - id: D6
    description: "The owner's own stack runs with real secrets, the real backup key is created and a second copy stored in the password manager, and a backup and restore pass on that stack"
    verification: []
    human_judgment: true
    rationale: "The plan's end-of-phase human check: real secrets, the owner's password manager and a browser view of https://localhost/health are not something a script can do"

duration: about 2h including the wait for Docker Desktop (about 30 min of active work)
completed: 2026-12-18
status: complete
plan_head_before: f9c0cc4aa60b1717945d87f78160ea18c72f5709b235b2df839ebfdf2691086c
plan_head_after: 2240c1fea1900991eaeec1bb4572c5aae6b3f1a1a1307ebf0eed12bb903f369d
commits: 3
---

# Phase 1 Plan 10: Deploy stack and encrypted, restore-tested backup Summary

**A Caddy + API + Postgres compose stack that runs end to end through HTTPS, with a pg_dump piped straight into GnuPG AES-256 encryption, a key-location guard, tamper and wrong-key rejection, and a decrypting restore test that matches row counts on all 12 public tables.**

## Performance

- **Duration:** about 30 min of active work, plus the wait for Docker Desktop at the checkpoint
- **Completed:** 2026-12-18T17:35:00Z
- **Tasks:** 3 of 3
- **Files:** 10 created (9 from the plan plus `deploy/.gitattributes`)
- **`commits: 3`** is the 2 task commits plus the SUMMARY commit. `plan_head_after` is the last task commit; the SUMMARY commit follows it.

## Accomplishments

- **Stack (D-11):** `docker compose up --build --wait` brought up postgres, api and caddy; `ps --services` lists exactly those three. GET /health through Caddy over HTTPS returned 200, the owner seeded inside the api container logged in through Caddy (200) and read GET /v1/company (200). The api applies migrations before it listens.
- **Encrypted backup (D-12):** the smoke's backup directory held exactly one `bh-<UTC>.dump.gpg`, with no `.dump` and no `.partial`, and the file did not start with `PGDMP`.
- **Refusals:** a copy with the byte at half the file size replaced by its complement and the original file opened with a second random key both exit non-zero with `DECRYPT FAILED` and no `RESTORE OK` (`TAMPER REJECTED`).
- **Restore:** the original file with the right key restored into a scratch database and every public table's row count matched: `RESTORE OK tables=12`.
- **Teardown:** after the run `docker compose -p bh-smoke ps -q` printed nothing, no `bh-smoke` container, volume or network remained, `deploy/.env.smoke` and the temporary key and backup directories were gone.

Measurements from the live run (Docker Compose v5.8.1, Docker Engine 29.10.2, gpg (GnuPG) 2.4.9):

| Item | Value |
|------|-------|
| Image sizes | api 746 MB, postgres:18 704 MB, caddy:2 91.7 MB (as reported by `docker compose images`) |
| Time to healthy | 69 s on the first, cold run (includes the image build); 16 s on the second run with cached layers |
| RESTORE OK | tables=12 |
| Full smoke | about 85 s cold, about 30 s cached |

`deploy/smoke-result.log` (git-ignored, not committed) holds `SMOKE OK`, `ENCRYPTED OK`, `TAMPER REJECTED`, `RESTORE OK tables=12` and `finished_at=2026-12-18T17:34:45Z`, and no deploy script, compose file, Dockerfile or Caddyfile is newer than it.

## Task Commits

1. **Task 1: Dockerfile, compose stack, Caddyfile, backup/restore/smoke scripts and the runbook** - `0537b6d` (feat)
2. **Task 2: Install Docker Desktop** - checkpoint:human-action, answered "docker ready"; no commit
3. **Task 3: End-to-end compose smoke** - `2240c1f` (fix: the smoke now requires `DECRYPT FAILED` for the two rejections). The first run of the committed Task 1 files passed unchanged; the change only strengthens the check.

**Plan metadata:** the commit that adds this SUMMARY (docs).

## Files Created/Modified

- `deploy/Dockerfile`, `.dockerignore` - non-root Node 24 image, production dependencies only, migrations then server
- `deploy/docker-compose.yml`, `deploy/Caddyfile`, `deploy/.env.example` - the three-service stack and its configuration
- `deploy/scripts/backup.sh`, `restore-test.sh`, `smoke-compose.sh` - encrypted backup, decrypting restore test, end-to-end smoke
- `deploy/README.md` - runbook, "Backup encryption and keys", backup and restore procedure, steps left to the real deploy
- `deploy/.gitattributes` - keeps LF line endings in scripts and container files

## Decisions Made

See `key-decisions` above. Scheduling and off-site shipping stay with the real deploy before Phase 4 (D-12) and are listed as such in the README.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing critical] Added deploy/.gitattributes**
- **Found during:** Task 1
- **Issue:** the repository has `core.autocrlf=true`; scripts checked out on Windows would get CRLF and break on the VPS and in the image build.
- **Fix:** `deploy/.gitattributes` forces `eol=lf` for `*.sh`, Dockerfile, Caddyfile, `*.yml` and `.env.example`.
- **Committed in:** 0537b6d

**2. [Design choice] backup.sh verifies through a container file instead of piping into `pg_restore --list`**
- **Found during:** Task 1
- **Issue:** `pg_restore --list` reading a pipe can exit before consuming it, which makes gpg fail on SIGPIPE under pipefail.
- **Fix:** the decrypted stream is written to a umask-077 file in the container, `pg_restore --list` runs on it, and the trap deletes it. The file is still accepted only after the whole stream decrypts and pg_restore reads its table of contents.
- **Committed in:** 0537b6d

**3. [Design choice] Seed through stdin with `node --import tsx src/cli/seed-owner.ts`; HTTPS client in the smoke is node fetch**
- **Found during:** Task 1
- **Fix:** the owner values travel over stdin so the password is on no command line; node replaces `curl -k`, which the checkpoints reference calls unreliable under Windows MSYS.
- **Committed in:** 0537b6d

**4. [Rule 1 - Weak check] Smoke rejections now require DECRYPT FAILED**
- **Found during:** Task 3
- **Issue:** a rejection by any non-zero exit would also pass if docker or the script failed for an unrelated reason.
- **Fix:** both negative checks also require `DECRYPT FAILED` in the output; the full smoke was rerun and passed.
- **Committed in:** 2240c1f

---

**Total deviations:** 4 (1 missing critical, 2 design choices, 1 weak check). **Impact on plan:** none of them weakens the encryption, the key guard or the tamper and wrong-key checks; the last one tightens them.

## Issues Encountered

None. The first live smoke run passed without any fix to the deploy files.

## Authentication Gates

Task 2 was the plan's `checkpoint:human-action` (Docker Desktop is not installable by the agent). It was answered "docker ready" and verified (`docker compose version` v5.8.1, engine 29.10.2).

## Known Stubs

None.

## Threat Flags

None. The new surface is the Caddy entry point and the backup tooling, both covered by T-1-42 to T-1-52.

## User Setup Required

Docker Desktop (done). For the real deploy and the end-of-phase human check: create the real backup key as described in `deploy/README.md`, store a second copy in the password manager, and keep `DATA_ENCRYPTION_KEY` backed up separately from the dumps.

## Next Phase Readiness

- Phase 1's deploy skeleton is delivered; the same compose file runs on the VPS.
- Left to the real deploy before Phase 4 (D-12): scheduling the backup and shipping the encrypted files off-site, followed by a restore test from the off-site copy.
- Wave gate commands (`pnpm -r test && pnpm -r typecheck && pnpm lint`) are for the orchestrator; no application code changed in this plan.

## Self-Check: PASSED

- All ten created files exist (checked with `[ -f ]`); commits `0537b6d` and `2240c1f` are ancestors of HEAD.
- Task 3 verify command passes against the current `deploy/smoke-result.log`; the teardown is clean.

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-18*
