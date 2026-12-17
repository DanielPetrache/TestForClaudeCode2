---
phase: 01-foundation-master-data
plan: 01
subsystem: infra
tags: [package-legitimacy-gate, npm, pnpm, gpg, ibantools, embedded-postgres, supply-chain]

# Dependency graph
requires: []
provides:
  - "Owner-approved pinned npm dependency list for every install in plans 01-02 to 01-10"
  - "Owner approval of GnuPG (gpg) as the backup-encryption tool for plan 01-10"
  - "Owner approval of ibantools 4.5.4 (plan 01-04) and embedded-postgres 18.7.0-beta.19 (plan 01-02)"
affects: [01-02, 01-04, 01-10]

actuals:
  tokens: 1800
  tasks: 2
  commits: 0

tech-stack:
  added: []
  patterns:
    - "Package legitimacy gate: no package-manager install runs before explicit owner approval of exact names and pins"

key-files:
  created: []
  modified: []

key-decisions:
  - "Full pinned npm list approved as written, no replacement pins"
  - "gpg approved at /usr/bin/gpg, GnuPG 2.4.9, for plan 01-10 backup encryption"
  - "ibantools 4.5.4 approved: plan 01-04 uses it, the hand-written isValidIban fallback does not apply"
  - "embedded-postgres 18.7.0-beta.19 approved: plan 01-02 uses that exact pin (never the npm latest tag, a PG 19 beta); the TEST_DATABASE_URL fallback is not needed"

patterns-established:
  - "Approval gate: both checkpoints are gate=blocking-human and are never auto-approved"

requirements-completed: []  # This plan only gates BASE-02..05; it does not complete them.

# Metrics
duration: n/a (two checkpoint approvals, no code work)
completed: 2026-12-17
status: complete
plan_head_before: 9b47bc5e6a126afb81e508af0d8c613373906cc4004b2f3e9544225f35c7a88f
plan_head_after: 9b47bc5e6a126afb81e508af0d8c613373906cc4004b2f3e9544225f35c7a88f
---

# Phase 1 Plan 01: Package Approval Gate Summary

**Owner approved the pinned npm dependency list, the gpg backup tool, ibantools and embedded-postgres before any install.**

## Performance

- **Duration:** n/a (two checkpoint approvals, no code work)
- **Completed:** 2026-12-17
- **Tasks:** 2 of 2 (both `checkpoint:human-verify`, `gate="blocking-human"`, both resolved by the owner)
- **Files modified:** 0 (this SUMMARY is the only artifact)

## Accomplishments

- Both blocking-human checkpoints were answered by the owner. Nothing was installed.
- The exact package names and pinned versions plans 01-02 to 01-10 may install are fixed (see below).
- No fallback was selected: every package in the plan was approved.

## Approved dependency list

Owner replies, quoted verbatim (given directly to the orchestrator session):

- Task 1. The orchestrator asked "Do you approve the Task 1 package list and gpg as written?" and the owner replied: "Yes"
- Task 2, first reply to the checkpoint: "I approve both"

No version was changed, so no replacement pins exist. Plan 01-02 installs the pins below exactly as written.

### Tooling (global / root devDependencies)

- pnpm 12.29.0 (installed with `npm install -g pnpm@12.29.0`)
- typescript 6.0.3 (pin `~6.0.3`, NOT 7.x)
- eslint 10.17.0
- typescript-eslint 8.76.0
- vitest 5.1.2
- tsx 4.23.16 (also a runtime dependency of @bh/api: production runs `node --import tsx`)

### @bh/api dependencies

- fastify 5.12.9
- fastify-plugin 6.0.1
- zod 4.6.7
- fastify-type-provider-zod 7.0.0
- @fastify/swagger 9.10.0
- @fastify/rate-limit 11.3.0
- @fastify/helmet 13.2.1
- @fastify/cors 11.4.3
- drizzle-orm 0.45.4 (NOT the 1.0 RC line)
- pg 8.23.1
- pg-boss 12.42.0 (the CLAUDE.md pin, not 12.42.1)
- jose 6.3.1
- @node-rs/argon2 2.2.2
- decimal.js 10.6.0

### @bh/api devDependencies

- drizzle-kit 0.31.11
- @types/pg 8.23.1
- @types/node 24.x
- embedded-postgres 18.7.0-beta.19 (approved in Task 2, tests only)

### @bh/fiscal dependencies

- decimal.js 10.6.0
- ibantools 4.5.4 (approved in Task 2)

### @bh/contracts dependencies

- zod 4.6.7

### Deliberately NOT installed

pino as a direct dependency (Fastify's bundled logger is used), @fastify/sensible (own error module), date-fns, axios/got.

### OS tool: gpg (for plan 01-10)

- **Approved** as written.
- Path: `/usr/bin/gpg` (the copy shipped with Git for Windows). Version: `gpg (GnuPG) 2.4.9`.
- Plan 01-10 uses it for `gpg --symmetric` (AES-256 with integrity check) encryption of every backup and the decrypt step of the restore test. On the Linux deploy box it comes from the distribution's own `gnupg` package, never from a third-party download.

## Task 2 decisions (per package)

| Package | Version | Decision | Consumer | Fallback |
| ------- | ------- | -------- | -------- | -------- |
| ibantools | 4.5.4 | APPROVED | plan 01-04 (@bh/fiscal) | Not applied: plan 01-04 does not need to hand-write `isValidIban` |
| embedded-postgres | 18.7.0-beta.19 | APPROVED | plan 01-02 (@bh/api devDependency, test global setup) | Not applied: no external `TEST_DATABASE_URL` Postgres is required. Plan 01-02 must pin 18.7.0-beta.19 and never use the npm `latest` tag (a PostgreSQL 19 beta) |

## Pre-checks by the earlier executor (read-only)

- Every pinned `package@version` in the list exists on npm.
- `gpg` is at `/usr/bin/gpg`, version 2.4.9.
- Node is v26.15.0.

## Task Commits

None. Both tasks were checkpoint-only and produced no repository changes.

**Plan metadata:** the commit that adds this SUMMARY (`docs(01-01): complete package approval gate plan`).

## Files Created/Modified

None, apart from this SUMMARY.

## Decisions Made

- The npm list, gpg, ibantools and embedded-postgres were all approved as written.
- The package-legitimacy gate stays in force: later plans install only what this SUMMARY lists. Any new package needs a new approval.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. Two earlier executors paused at the checkpoints without committing anything, and their worktrees were removed by the harness. This continuation started from the base commit.

## User Setup Required

The ANAF e-Factura OAuth developer-application registration (`user_setup` in the plan frontmatter) is **pending owner action**. It needs the qualified certificate / USB token in a desktop browser at the ANAF portal (logincert.anaf.ro), using the procedure document "Oauth_procedura_inregistrare_aplicatii_portal_ANAF". Registration has external lead time and is needed for Phase 4. It does not block any Phase 1 task.

## Next Phase Readiness

- Plan 01-02 may run the first `pnpm install` with the approved list and the embedded-postgres pin.
- Plan 01-04 may depend on ibantools 4.5.4.
- Plan 01-10 may depend on gpg 2.4.9 at /usr/bin/gpg.
- Docker Desktop is needed only in plan 01-10.
- No blockers.

## Self-Check: PASSED

- Plan-specified artifacts: none (plan lists `artifacts: []`). The only file is this SUMMARY, which exists.
- Commits: none were made by tasks (`commits: 0` is correct, checkpoint-only plan, no code changes; `git status` was clean at start).

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-17*
