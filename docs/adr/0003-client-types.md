# ADR 0003: Three client types in one table

Status: accepted (Phase 1, plan 01-08, decision D-04)

## Context

The PFA invoices three kinds of customer: a Romanian company (identified by a CUI that can be
checked against ANAF), a private individual (who may or may not have a CNP on file) and a foreign
client (free-form address, an optional foreign tax identifier). Phase 2 snapshots a client onto
each invoice by value and Phase 4 maps the same data into the CIUS-RO UBL XML, so the shape chosen
now is costly to change once clients, forms and the XML mapping depend on it.

## Decision

- **One `clients` table with a `client_type` column** (`ro_company`, `individual`, `foreign`), not
  three tables. The types share almost every column (name, address, contact, archive state), and
  invoices reference one client id whatever its kind. Per-type rules are CHECK constraints that
  mirror the Zod contracts, so the database rejects an inconsistent row even if the API is bypassed:
  - a Romanian company has a CUI of 2-10 digits and country `RO`; no other type has a CUI;
  - a foreign client has a country other than `RO` and no county or sector;
  - a Romanian address always carries an ISO 3166-2:RO county code, and a sector 1-6 exactly when
    the county is `B`;
  - a CNP exists only on an individual and a foreign tax id only on a foreign client.
- **The CNP is optional and encrypted.** An individual's CNP is personal data: it is stored only as
  AES-256-GCM ciphertext (`v1:` + base64 of IV, tag and ciphertext) bound to the client id through
  the AAD `client:<id>:cnp`, with the key in the environment (`DATA_ENCRYPTION_KEY`), never in the
  database or its backups. Responses expose `hasCnp` and a last-four mask; the audit trail records
  only `hasCnp` (the trail is append-only and cannot be erased). Only the CNP's format is checked
  (RESEARCH A2: the checksum was not verified).
- **Foreign addresses are free-form**: ISO alpha-2 country, city, optional street, number, details
  and a postal code of up to 20 characters. No county or sector, and no ANAF call: an individual's
  or foreign client's identifier is never sent to ANAF.
- **The CUI is unique per company including archived clients** (partial unique index on
  `(company_id, cui)`), so re-creating an archived client is answered with a 409 that names the
  existing client and whether it is archived, and the owner restores it instead of duplicating it.
- **ANAF data is a proposal, never a write** (D-01, D-02, D-03). Verification fields
  (`anaf_verified_at`, `vat_payer_checked_at`, `anaf_snapshot`) are set only from a `found` result
  the server itself obtained; a client that ANAF cannot confirm is still saved and carries the
  warning `not_verified_at_anaf`.
- Clients are archived and restored, never deleted.

## Consequences

- Adding a fourth kind of client is a CHECK change plus contract, form and mapping work, which is
  why this decision is recorded as costly to reverse.
- Splitting into three tables later would mean migrating every foreign key from invoices; the single
  table avoids that at the price of nullable per-type columns held in line by CHECKs.
- Phase 4 maps each type to the UBL buyer party: a Romanian company uses its CUI as the party
  identifier and legal entity company id (with the `RO` prefix when the client is a VAT payer); an
  individual is a party without a company identifier (the CNP is not placed in the XML unless a
  later phase and the accountant require it); a foreign client uses its country code and foreign
  tax id. The exact CIUS-RO rules are verified at the start of Phase 4.
- Backups hold CNP ciphertext only; losing `DATA_ENCRYPTION_KEY` makes stored CNPs unrecoverable,
  so the key is backed up separately from the database dump.
