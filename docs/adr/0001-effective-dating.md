# ADR 0001: Start-date-only effective dating

Status: accepted (Phase 1, plan 01-06)

## Context

Fiscal facts change over time and invoices must be issued under the rules in force on the issue
date: the company's VAT status (non-payer, then payer from a registration date), the VAT rates
(19% and 9% until 2025-07-31, 21% and 11% from 2025-08-01, Law 141/2025) and thresholds such as
the VAT exemption ceiling. A boolean `is_vat_payer` on the company or a literal rate stored on a
service goes stale at the next change and silently rewrites the meaning of old documents.

The data also feeds legal documents, so an ambiguous state (a gap with no regime, or two periods
that overlap) must be impossible to represent, not merely unlikely.

## Decision

- Every effective-dated table stores only the **start date** (`valid_from`). A row is in force from
  its `valid_from` until the next row's `valid_from`. With one start date per row, a gap or an
  overlap cannot exist.
- The only structural constraint is a unique key on the owner of the series plus the start date:
  `UNIQUE (company_id, valid_from)` on `company_vat_periods`, `UNIQUE (category, valid_from)` on
  `vat_rates`, `UNIQUE (key, valid_from)` on `fiscal_parameters`.
- Resolution goes through one implementation only: `vatStatusOn(periods, date)` and
  `vatRateOn(rows, category, date)` in `@bh/fiscal`. Services load rows and call the resolver;
  they never duplicate the rule in SQL (`ORDER BY ... LIMIT 1`) or in a constant. Both resolvers
  are tested on each side of a boundary (2025-07-31 and 2025-08-01, 2026-12-31 and 2027-01-01).
- VAT rates are a category (`standard`, `reduced`, `zero`, `exempt`) plus a dated table. `zero` and
  `exempt` are always 0.00; `standard` and `reduced` are rows of `vat_rates`. No service stores a
  literal rate.
- Nothing invents a regime. No VAT period is created by seeding, by `PUT /v1/company` or by a
  default; until the owner enters one, the regime read-back answers `404 no_regime_on_date`.
- History is protected by `companies.fiscal_lock_date`, set by Phase 2's invoice-issue transaction
  to the latest issued invoice date. Any insert, edit or delete of a VAT period whose date (old or
  new) is on or before the lock date is refused with `409 fiscal_lock`. The guard runs under
  `SELECT ... FOR UPDATE` on the company row, so a concurrent issue cannot slip between the check
  and the write. A correction at or before the lock date is made by inserting a later period,
  never by editing the past. Every change writes an audit row.
- Alternative considered: a `daterange` column with `EXCLUDE USING gist` to forbid overlaps. It was
  verified to work and is kept as a fallback, but the start-date-only model needs no exclusion
  constraint and cannot be put into an inconsistent state in the first place.

## Consequences

- "The regime on any date" is a lookup over a short, ordered list; the resolver is pure and
  unit-tested, and the same function answers the API, the invoice issue step (Phase 2) and the
  catalog (plan 01-09).
- Ending a regime is expressed by inserting the next period (for example a return to non-payer),
  not by setting an end date. A period cannot be "closed" without a successor.
- Deleting or moving an early period is possible only while it is newer than the lock date, so a
  mistake in the first period entered cannot be fixed once an invoice has been issued under it;
  the owner adds a later correcting period instead.
- `vat_exemption_threshold` is seeded as 300000.00 from 2025-01-01 and 395000.00 from 2025-09-01
  with a source text that marks the second value as unconfirmed (RESEARCH A3). An accountant must
  confirm it before Phase 5 uses it.
- Rates and thresholds are data: a future change is a new row in a migration, not a code change.
