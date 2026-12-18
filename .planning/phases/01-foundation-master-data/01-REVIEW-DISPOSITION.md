---
phase: 01
review: 01-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "CORS plugin allows only GET/HEAD/POST, so PUT/PATCH/DELETE fail from a browser origin"
  - id: WR-02
    severity: warning
    disposition: open
    title: "Client list is silently capped at 50 rows with no pagination or truncation signal"
  - id: WR-03
    severity: warning
    disposition: open
    title: "`normalizeRoText` collapses all whitespace, so multi-line text loses its line breaks"
  - id: WR-04
    severity: warning
    disposition: open
    title: "The unhandled-error logger emits Drizzle `params`, which can include plaintext identifiers"
  - id: WR-05
    severity: warning
    disposition: open
    title: "Bank-account unique violations are misreported, and concurrent default switches can deadlock"
  - id: WR-06
    severity: warning
    disposition: open
    title: "`PATCH /v1/services/:id` accepts an empty body and writes a no-op update plus an audit row"
  - id: WR-07
    severity: warning
    disposition: open
    title: "Impossible-state guards after one-row-in/one-row-out mapping and a dead `?? '0.00'`"
  - id: IN-01
    severity: info
    disposition: open
    title: "`PATCH` VAT period to `non_payer` requires an explicit `vatNumber: null`"
  - id: IN-02
    severity: info
    disposition: open
    title: "A CUI with a leading zero can never be verified at ANAF"
  - id: IN-03
    severity: info
    disposition: open
    title: "Integer overflow on allocation when a series is seeded at the maximum"
  - id: IN-04
    severity: info
    disposition: open
    title: "Test database uses `--locale=C`, production Postgres uses the image default"
  - id: IN-05
    severity: info
    disposition: open
    title: "Framework 4xx errors are all reported with code `validation_error`"
  - id: IN-06
    severity: info
    disposition: open
    title: "`differs_from_anaf` compares names case-sensitively against ANAF's upper-case names"
  - id: IN-07
    severity: info
    disposition: open
    title: "Individual clients' name, email, phone and address go into the append-only audit table"
  - id: IN-08
    severity: info
    disposition: open
    title: "Bearer scheme match is case-sensitive"
  - id: IN-09
    severity: info
    disposition: open
    title: "`HOST` defaults to `0.0.0.0`"
  - id: IN-10
    severity: info
    disposition: open
    title: "`vat_rates` has no row before 2025-01-01"
open: 17
total: 17
recorded: 2026-12-18T17:56:07.213Z
---

# Phase 01: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | open | - |
| WR-02 | warning | open | - |
| WR-03 | warning | open | - |
| WR-04 | warning | open | - |
| WR-05 | warning | open | - |
| WR-06 | warning | open | - |
| WR-07 | warning | open | - |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |
| IN-05 | info | open | - |
| IN-06 | info | open | - |
| IN-07 | info | open | - |
| IN-08 | info | open | - |
| IN-09 | info | open | - |
| IN-10 | info | open | - |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
