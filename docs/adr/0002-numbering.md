# ADR 0002: Counter-row document numbering

Status: accepted (Phase 1, plan 01-09)

## Context

Romanian fiscal invoices must carry a continuous, unique number within a series, and the owner is
moving from SmartBill, so the first number issued here has to continue SmartBill's sequence (D-06).
The printed form is fixed by the owner (D-07): the series prefix, one space, then the number
left-padded with zeros, for example `ABC 0043`. The number is continuous and does not reset at the
start of a year, and no historical SmartBill numbers are imported (D-08).

A gap in the sequence is a compliance problem, not a cosmetic one. A database sequence or identity
column hands out a value outside the transaction's isolation: when the issuing transaction rolls
back (a failed insert, a validation error after allocation, a crash), the value is already consumed
and the series has a hole.

## Decision

- **The counter is a column of the series row.** `numbering_series.next_number` is a plain integer
  with no default, no sequence and no identity. There is no `nextval` anywhere in the schema, and a
  test reads `information_schema` to keep it that way.
- **Allocation is one statement on the caller's transaction.**
  `allocateNumber(tx, ctx, seriesId)` runs
  `UPDATE numbering_series SET next_number = next_number + 1 ... WHERE id AND company_id AND archived_at IS NULL RETURNING next_number - 1, prefix, pad_width`.
  It never opens a transaction of its own. The row lock taken by the UPDATE therefore lasts until
  the caller commits or rolls back: concurrent issuers queue on the row, each sees the committed
  result of the one before, and a rolled-back allocation leaves the counter untouched. Phase 2 calls
  it inside the transaction that inserts the invoice, so the number and the invoice are committed
  together or not at all.
- **Seed = last issued number + 1 (D-06).** The owner enters SmartBill's last issued number; the
  series stores `initial_next_number = next_number = last + 1`. Entering the next number instead
  would be an off-by-one waiting to happen, which is why the API takes the last issued one. `0`
  means a new prefix starting at 1.
- **Edit only before the first allocation.** Prefix, pad width and seed can be changed while
  `next_number = initial_next_number`; afterwards `PATCH` answers `409 series_in_use`. The rule is
  checked twice: under a `FOR UPDATE` lock of the row, and again in the `WHERE` of the `UPDATE`
  itself. A changed seed sets both counters. No route and no service function writes `next_number`
  except `allocateNumber`; the request contracts are strict, so a body carrying `nextNumber` or
  `initialNextNumber` is a 400.
- **Database CHECKs back the API:** prefix `^[A-Z0-9]{1,10}$`, pad width 1 to 10, seed >= 1 and
  `next_number >= initial_next_number`, document type `invoice` or `proforma` (D-05).
- **Prefixes stay reserved.** `UNIQUE (company_id, prefix)` covers every series of the company,
  invoice and proforma alike, archived ones included, because issued numbers carry the prefix. A
  series is archived, never deleted.
- **Format (D-07).** `formatDocumentNumber(prefix, padWidth, n)` from `@bh/fiscal`: prefix, one
  space, the number padded to `padWidth`; a number wider than the pad is never truncated
  (`WID 100` for width 2).

## Reversibility

One-way. The printed format is a fiscal record as soon as the first invoice is issued under it.
The owner settled the format in CONTEXT.md (D-07), so no further decision is pending. What stays
changeable is the prefix, width and seed of a series that has not issued a number.

## Consequences

- Issuing is serialised per series: two invoices of the same series never allocate in parallel. For
  one PFA this is the correct trade; a different series does not wait.
- Phase 2 must call `allocateNumber` last-but-one in the issue transaction (after the invoice
  content is validated, before the commit), so a failure after allocation rolls the number back and
  the lock is held for as short a time as possible.
- The counter is a 32-bit integer; the largest accepted seed (`lastIssuedNumber` 2147483646) leaves
  exactly one number. This is far beyond any realistic volume and is rejected at the contract.
- A document number that was issued is never reused: voiding an invoice is a Phase 2 concern (a
  credit note or a cancelled-document record), not a counter rewind.

## Concurrency proof

`apps/api/test/numbering-concurrency.test.ts` opens 20 transactions together on a dedicated pool of
20 connections (`createDb(url, { max: 20 })`). Each records `pg_backend_pid()` and waits at a
20-party barrier; the 20th arrival counts `pg_stat_activity` rows with an open transaction on the
test database. The test asserts at least 20 open transactions and 20 distinct backend pids, so the
transactions overlapped for real, and that the allocated numbers are exactly 43..62 with the counter
at 63. A second case caps the pool at 3 connections and expects the barrier to fail with
"only k of 20 transactions in flight", proving the test cannot pass with serialised transactions. A
third case rolls an allocation back and shows the next committed allocation returns the same number.
