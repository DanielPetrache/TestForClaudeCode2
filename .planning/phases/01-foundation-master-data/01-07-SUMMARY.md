---
phase: 01-foundation-master-data
plan: 07
subsystem: anaf-lookup
tags: [anaf, cui, fetch, zod, throttle, cache, fastify, vitest, tdd]

# Dependency graph
requires:
  - phase: 01-foundation-master-data
    provides: "01-03 protected /v1 scope and the anaf route stub; 01-04 normalizeCui/isValidCui/normalizeRoText/codePointLength/COUNTY_CODES; 01-05 audit_events; 01-02 AppDeps/AppError/buildTestApp"
provides:
  - "AnafLookupPort, AnafLookupResult, AnafCompanyProposal, AnafWarning (modules/anaf/port.ts)"
  - "mapAnafFound: lenient Zod mapper, registered office first with fiscal-domicile fallback, county/sector mapping, caps that reject instead of truncating"
  - "createHttpAnafLookup: native fetch, 1100 ms serialised throttle, queue cap with busy, 8 s timeout, 256 KB body cap, https-only, never throws"
  - "createLookupCache: positive-only 10-minute cache, 200 entries, oldest evicted"
  - "getAnafLookup(deps): injected fake in tests, one memoised HTTP adapter otherwise; AppDeps.anafLookup"
  - "GET /v1/anaf/company-lookup (read-only, 30/min per user) and @bh/contracts/anaf (AnafLookupQuery, AnafLookupResponse)"
  - "test/helpers/fake-anaf.ts: createFakeAnafLookup and foundFromFixture for 01-08"
  - "Five recorded ANAF v9 fixtures and the capture script"
affects: [01-08, phase-04-efactura]

# Actuals (#2632)
actuals:
  tokens: 16600
  tasks: 3
  commits: 6

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "External services sit behind a port with a never-throwing adapter; failures are result values (unavailable + reason), not exceptions"
    - "Untrusted third-party JSON: z.looseObject with every field optional, per-field code-point caps that reject (no truncation), identifier echo check"
    - "Outbound-call hygiene: input gate in the route and again in the adapter (check-digit-valid CUI only), serialised throttle, bounded queue, abort-race timeout, positive-only cache"
    - "Route-level rate limit keyed by req.ctx.userId on the preHandler hook"

key-files:
  created:
    - apps/api/scripts/capture-anaf-fixtures.ts
    - apps/api/test/fixtures/anaf/found-14399840-bucuresti.json
    - apps/api/test/fixtures/anaf/found-5022670-cluj.json
    - apps/api/test/fixtures/anaf/found-2816464-bacau.json
    - apps/api/test/fixtures/anaf/not-found-99999999.json
    - apps/api/test/fixtures/anaf/bad-request.json
    - apps/api/src/modules/anaf/port.ts
    - apps/api/src/modules/anaf/mapper.ts
    - apps/api/src/modules/anaf/http-adapter.ts
    - apps/api/src/modules/anaf/cache.ts
    - apps/api/src/modules/anaf/index.ts
    - apps/api/src/modules/anaf/deps.ts
    - packages/contracts/src/anaf.ts
    - apps/api/test/helpers/fake-anaf.ts
    - apps/api/test/anaf-mapper.test.ts
    - apps/api/test/anaf-lookup.test.ts
    - apps/api/test/anaf-route.test.ts
    - apps/api/test/anaf-live.test.ts
  modified:
    - apps/api/src/modules/anaf/routes.ts

key-decisions:
  - "The fixtures are REAL captures (HTTP 200/200/200/404/400 from the live ANAF v9 service on 2026-12-17), none synthetic; only the three public CUIs 14399840, 5022670, 2816464, plus 99999999 and one malformed body were sent"
  - "The adapter repeats the route's CUI check (digits 2-10 plus check digit, ISO date) as defence in depth, so even a future caller of the port cannot send a CNP or a mistyped CUI; the not_found adapter tests therefore use a check-digit-valid CUI with a notFound body"
  - "Queue cap semantics: one running plus maxQueue (5) waiting; pending is counted synchronously so refusal with 'busy' is deterministic"
  - "Queued callers re-check the cache after their turn, so two simultaneous lookups of the same CUI cost one ANAF request"
  - "The response body is read through a streaming reader with a 262144-byte cap (content-length checked first), not res.text() on an unbounded body"
  - "Registered office is replaced by the fiscal domicile only when the office has neither locality nor street AND the domicile has one of them; otherwise the office is kept (no empty address with a misleading warning)"
  - "AnafLookupResponse types countyCode as string and sector as 1-6 number rather than the 42-code enum; the mapper already guarantees the enum, and the port type from the plan is string | null"
  - "getAnafLookup takes an optional logger (app.log), so the memoised adapter logs {cui,status,reason,ms} through the app logger, never request-scoped"

patterns-established:
  - "A response from a third-party service is mapped by one pure function (mapAnafFound) that returns an invalid marker instead of throwing; the adapter turns the marker into unavailable/invalid_response"
  - "Tests inject fetch, clock and sleep; no test touches the network. ANAF_LIVE=1 is the only opt-in to the real endpoint"
  - "Wave tests that boot embedded PostgreSQL in parallel worktrees must set TEST_PG_PORT to a distinct port"

requirements-completed: [BASE-03]  # copied verbatim from the plan frontmatter; the orchestrator decides when it reads Complete

coverage:
  - id: D1
    description: "Lookup of RO14399840 returns a normalised proposal: name, county B, sector 6, city București, Reg. Com. number, VAT-payer flag, comma-below diacritics; nothing is written to the database"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/anaf-route.test.ts#returns found with the normalised proposal for RO14399840 and writes nothing"
        status: pass
      - kind: unit
        ref: "apps/api/test/anaf-mapper.test.ts#mapAnafFound - Bucharest"
        status: pass
    human_judgment: false
  - id: D2
    description: "Cluj and Bacău map to CJ / BC, no sector, locality without the Mun. prefix; fiscal-domicile fallback with the address_from_fiscal_domicile warning; county_unmapped for codes outside the 42"
    requirement: BASE-03
    verification:
      - kind: unit
        ref: "apps/api/test/anaf-mapper.test.ts#mapAnafFound - other counties"
        status: pass
      - kind: unit
        ref: "apps/api/test/anaf-mapper.test.ts#falls back to the fiscal domicile (sector 2) with a warning when the registered office is blank"
        status: pass
    human_judgment: false
  - id: D3
    description: "404 notFound -> not_found, 400 -> invalid_input, 5xx/429/network/timeout/non-JSON/empty found/cui mismatch/oversize body/over-cap field -> unavailable; the route still answers 200"
    requirement: BASE-03
    verification:
      - kind: unit
        ref: "apps/api/test/anaf-lookup.test.ts#createHttpAnafLookup - status mapping"
        status: pass
      - kind: unit
        ref: "apps/api/test/anaf-lookup.test.ts#createHttpAnafLookup - invalid 200 responses"
        status: pass
      - kind: integration
        ref: "apps/api/test/anaf-route.test.ts#maps a port unavailable to 200 {status: unavailable, warnings: []} without the reason"
        status: pass
    human_judgment: false
  - id: D4
    description: "Inactive taxpayer, VAT on collection and split VAT come back as warnings next to the proposal"
    requirement: BASE-03
    verification:
      - kind: unit
        ref: "apps/api/test/anaf-mapper.test.ts#mapAnafFound - status warnings"
        status: pass
    human_judgment: false
  - id: D5
    description: "Lookups are at least 1100 ms apart, a found result is cached for 10 minutes, not_found and unavailable are never cached, more than 5 waiting callers get busy"
    requirement: BASE-03
    verification:
      - kind: unit
        ref: "apps/api/test/anaf-lookup.test.ts#starts the second fetch at least 1100 ms after the first"
        status: pass
      - kind: unit
        ref: "apps/api/test/anaf-lookup.test.ts#createHttpAnafLookup - positive cache"
        status: pass
      - kind: unit
        ref: "apps/api/test/anaf-lookup.test.ts#refuses callers beyond the queue cap with unavailable busy, without waiting"
        status: pass
    human_judgment: false
  - id: D6
    description: "A wrong check digit, a 13-digit CNP-like value or non-numeric text returns 400 validation_error and the port is never called; 401 without a token; 429 on the 31st lookup in a minute"
    requirement: BASE-03
    verification:
      - kind: integration
        ref: "apps/api/test/anaf-route.test.ts#answers 400 validation_error for %s and sends nothing to ANAF"
        status: pass
      - kind: integration
        ref: "apps/api/test/anaf-route.test.ts#allows 30 and refuses the 31st"
        status: pass
      - kind: integration
        ref: "apps/api/test/route-auth.test.ts#every registered route outside the public allow-list returns 401 without a token"
        status: pass
    human_judgment: false
  - id: D7
    description: "The real ANAF service still answers in the shape the mapper expects (opt-in smoke test)"
    verification:
      - kind: integration
        ref: "ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live"
        status: unknown
    human_judgment: true
    rationale: "The live test is skipped by default so the suite stays offline; the fixtures were captured live on 2026-12-17 (so the contract was observed once), but the test itself was not run against ANAF. Run it once on a networked machine at the end of the phase"

# Metrics
duration: 14 min
completed: 2026-12-17
status: complete
plan_head_before: 7b087b5bac6ac02a3dfee181408c98d8af36e3da666a2c46ff5410b085a74dee
plan_head_after: 1595bf9998faeb4a642b0b9b76554292b285858577d805bb31616206ef2e3446
commits: 6
---

# Phase 1 Plan 07: ANAF Company Lookup Summary

**Read-only `GET /v1/anaf/company-lookup` over an `AnafLookupPort`: a lenient, length-capped ANAF v9 mapper (county/sector, fiscal-domicile fallback, cedilla-to-comma-below), a native-fetch adapter with 1100 ms throttle, 8 s timeout and positive cache, five recorded live fixtures, and a reusable offline fake for 01-08.**

## Performance

- **Duration:** about 14 min
- **Started:** 2026-12-17T19:29:00Z (approximate)
- **Completed:** 2026-12-17T19:43:00Z
- **Tasks:** 3 of 3 (all `tdd="true"`, each RED then GREEN)
- **Files modified:** 19 (18 created, 1 modified; the 5 fixtures are among the created files)

## Accomplishments

- **Mapper (T-1-26):** `mapAnafFound` parses with `z.looseObject` (every ANAF field optional, unknown keys ignored), picks the registered office or, when it has neither locality nor street, the fiscal domicile plus `address_from_fiscal_domicile`. County B gives city `București` and `sector = Number(cod_Localitate)` (1-6, else null plus `county_unmapped`); other counties drop a leading `Mun.`/`Municipiul`. Every text field goes through `normalizeRoText`; any value over its code-point cap, a wrong type, a missing `date_generale` or a non-numeric CUI returns `{invalid: true}` instead of a cut value. `iban` is never read.
- **Adapter (T-1-27, T-1-28, T-1-30):** POST of `[{cui: <number>, data}]` with native `fetch` only; calls serialised 1100 ms apart; a 6th waiting caller gets `busy` at once; `AbortSignal.timeout(8000)` raced against the whole exchange so a hung socket or body cannot outlive it; 256 KB streaming body cap; HTTP 404 with a `notFound` array is `not_found`, 400 is `invalid_input`, everything else (5xx, 429, network, timeout, non-JSON, empty `found`, CUI echo mismatch, mapper-invalid) is `unavailable` with a reason. The URL must be `https:` at construction. Only `found` is cached (10 min, 200 entries). It never throws and logs only `{cui, status, reason, ms}`.
- **Route (T-1-28, T-1-29):** the CUI is normalised and check-digit-validated before the port is touched; a wrong check digit, a 13-digit CNP-like value and `abc` all answer 400 `validation_error` with zero port calls (proved against the fake). The response carries `status`, `company` and `warnings` only: no `raw`, no `checkedAt`, no failure reason. It writes nothing (audit_events count unchanged). 30 lookups per minute per user, then 429. The owner-only guard (route-auth) covers it with no change.
- **Fixtures:** the five files are genuine captures from the live ANAF v9 service (200, 200, 200, 404, 400), taken with the recorded script, one request at a time 1.1 s apart; only public company CUIs were sent. `createFakeAnafLookup` and `foundFromFixture` give 01-08 an offline port.
- Wave gate: `pnpm -r test` (fiscal 74, contracts 36, api 153 passed and 1 skipped), `pnpm -r typecheck` and `pnpm lint` all exit 0.

## Task Commits

Each task followed RED then GREEN:

1. **Task 1: Fixtures, port types and mapper** - `fd2b804` (test), `229d917` (feat)
2. **Task 2: HTTP adapter and cache** - `3fefb57` (test), `68541a0` (feat)
3. **Task 3: Route, wiring, fake and live smoke** - `70e2a76` (test), `1595bf9` (feat)

**Plan metadata:** the `docs(01-07): complete ANAF company lookup plan` commit adding this SUMMARY.

## Files Created/Modified

See `key-files` in the frontmatter. `routes.ts` replaced the 01-03 stub body; `app.ts`, `config.ts`, `package.json`, the schema and the migrations were not touched (no migration was added; 0004 stays with 01-06).

## Decisions Made

See `key-decisions` in the frontmatter.

## TDD Gate Compliance

`workflow.tdd_mode` is not enabled in `.planning/config.json`, so `gsd_run check tdd-red-evidence` was not run; the cycle was followed by hand with a `test(01-07)` commit before each `feat(01-07)` commit and no REFACTOR commit.

- **Task 1 RED (`fd2b804`):** the RED commit carries a throwing `mapAnafFound` stub, so the tests load and run: 45 failed with `not implemented` (the behavior was absent) and 1 passed (the fixture-shape check). Semantic assessment: the target tests executed and failed on the missing behavior, not on an import, syntax or fixture fault. **GREEN (`229d917`):** 45 passed.
- **Task 2 RED (`3fefb57`):** throwing adapter and cache stubs; all 34 tests failed (the construction tests failed on the missing `https` message, not on the thrown stub error alone). Same assessment. **GREEN (`68541a0`):** 34 passed.
- **Task 3 RED (`70e2a76`):** the route did not exist, so the tests ran and failed on assertions (`expected 404 to be 200/400/401/429`); 12 failed, the live test was skipped. **GREEN (`1595bf9`):** anaf-route, anaf-live (skipped) and route-auth pass.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Test expectation typo and a wrong test row**
- **Found during:** Task 1 (first GREEN run)
- **Issue:** my test expected the Bucharest street `Șos. Virtuți`; the real fixture value is `Şos. Virtuţii`, so the correct normalised value is `Șos. Virtuții`. A `city` over-cap row in the table-driven test used the Bucharest fixture, whose city is the constant `București` (the locality is not read for county B), so it could never be invalid; the dedicated Cluj over-cap test already covers the city cap.
- **Fix:** corrected the expected string and removed the unreachable row.
- **Files modified:** `apps/api/test/anaf-mapper.test.ts`
- **Committed in:** `229d917`

**2. [Rule 2 - Missing Critical] Adapter repeats the CUI and date gate**
- **Found during:** Task 2 (T-1-29 review)
- **Issue:** the plan puts the check-digit gate only in the route. A later caller of the port (01-08 client flows) could then still send a malformed or CNP-like value.
- **Fix:** `lookup` returns `invalid_input` without a request unless the CUI is 2-10 digits with a valid check digit and the date is a real ISO date. Tests cover `14399841`, a 13-digit value, `abc`, `''`, `'1'` and a bad date (zero fetch calls).
- **Files modified:** `apps/api/src/modules/anaf/http-adapter.ts`, `apps/api/test/anaf-lookup.test.ts`
- **Committed in:** `68541a0`

**3. [Rule 1 - Bug] Contract type did not accept the port type**
- **Found during:** Task 3 (`pnpm -r typecheck`)
- **Issue:** the response contract used the 42-code enum for `countyCode`, but the planned port type is `string | null`, so the handler's return did not typecheck.
- **Fix:** the contract uses `z.string().nullable()` and a 1-6 integer for the sector; the mapper keeps the stricter guarantee.
- **Files modified:** `packages/contracts/src/anaf.ts`
- **Committed in:** `1595bf9`

**4. [Rule 3 - Blocking] Embedded PostgreSQL port collision with the parallel worktree**
- **Found during:** Task 2 (first run after the adapter commit reported one unhandled error and no tests)
- **Issue:** 01-06 runs in another worktree and the default `TEST_PG_PORT` 54340 was taken.
- **Fix:** all remaining runs used `TEST_PG_PORT=54371`; no file changed.
- **Verification:** the same suite passed on the free port.

### Fixture note (not a deviation)

The plan's behavior text says the Bucharest proposal name should contain `ș`/`ț`. The real company in that fixture is `DANTE INTERNATIONAL SA` (no diacritics), so the cedilla-to-comma-below assertions are made on the street (`Şos. Virtuţii` to `Șos. Virtuții`) and on an edited copy of the fixture with a cedilla name.

---

**Total deviations:** 4 auto-fixed (2 bugs, 1 missing critical, 1 blocking)
**Impact on plan:** none on scope; every touched file is in `files_modified`, no package was added, no migration, no change to `app.ts`, `config.ts`, `package.json`.

## Issues Encountered

- The Bucharest fixture's `scod_Postal` is `60787` (five digits, a leading zero was lost on ANAF's side), so the mapper returns `postalCode: null` for it, as the plan's "not six digits" rule says. The owner can enter it by hand.
- Git prints LF-to-CRLF warnings (autocrlf) on this Windows machine; stored content is unaffected.
- The `scripts/` directory is outside the API `tsconfig` include, so the capture script is linted but not type-checked; it was run once with `tsx`.

## User Setup Required

None - no external service configuration required. `ANAF_LOOKUP_URL` already exists in the config with the production default.

## Known Stubs

None in this plan's files. The throwing stubs existed only in the RED commits and were fully replaced in the GREEN commits. (The `clients`, `catalog` and `numbering` module route stubs from 01-03 remain for 01-08 and 01-09.)

## Threat Flags

None beyond the planned surface: `GET /v1/anaf/company-lookup` (protected, covered by route-auth) and one outbound HTTPS POST to the configured ANAF URL. T-1-26 (lenient parse, 256 KB cap, reject-not-truncate caps, echo check, raw server-side), T-1-27 (8 s abort), T-1-28 (1100 ms throttle, queue cap, 30/min per user, cache), T-1-29 (route and adapter gate, zero-call tests, log carries cui/status only), T-1-30 (URL from config, https required at construction) are mitigated and tested. T-1-31 accepted as planned. T-1-SC: no new package.

## Next Phase Readiness

- 01-08 can `import { getAnafLookup } from '../anaf'` and call `lookup(cui, todayBucharest(now))` before opening its write transaction; the `found` result keeps `raw` and `checkedAt` for the `anaf_snapshot` / `anaf_verified_at` columns (`raw-response-snapshot` is persisted there). In tests inject `createFakeAnafLookup({...})` and `foundFromFixture('found-14399840-bucuresti.json')` through `buildTestApp({ anafLookup })`.
- Run `ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live` once on a networked machine at the end of the phase (human check in the plan).
- When running api tests in parallel worktrees set a distinct `TEST_PG_PORT`.

## Self-Check: PASSED

- All 18 created files and the modified `routes.ts` exist on disk; the six commits `fd2b804`, `229d917`, `3fefb57`, `68541a0`, `70e2a76`, `1595bf9` are ancestors of HEAD and `git rev-list --count` from the plan base `7b087b5` gives 6.
- Acceptance criteria re-run: five fixtures with `httpStatus` and `body`; `grep -c normalizeRoText mapper.ts` = 7, `grep -c "AbortSignal.timeout" http-adapter.ts` = 1, `grep -c fetchImpl http-adapter.ts` = 3, `grep -c isValidCui routes.ts` = 2; anaf-live reported as skipped.
- Wave gate: `pnpm -r test`, `pnpm -r typecheck`, `pnpm lint` exit 0.

---
*Phase: 01-foundation-master-data*
*Completed: 2026-12-17*
