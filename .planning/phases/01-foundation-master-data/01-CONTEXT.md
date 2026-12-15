# Phase 1: Foundation & Master Data - Context

**Gathered:** 2026-12-15
**Status:** Ready for planning

<domain>
## Phase Boundary

Owner-only API with company profile, effective-dated VAT status periods, clients (with ANAF CUI autofill), services catalog and numbering series (seeded from SmartBill), on the fiscal foundation every later phase builds on (company-scoped schema, decimal money, job runner, audit table, deploy skeleton). Requirements: BASE-02, BASE-03, BASE-04, BASE-05. The auth mechanism that makes the API owner-only is built here; BASE-01 is verified end to end in Phase 3.

</domain>

<decisions>
## Implementation Decisions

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

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project
- `.planning/PROJECT.md` — scope, constraints, key decisions
- `.planning/REQUIREMENTS.md` — BASE-02..BASE-05 and traceability
- `.planning/ROADMAP.md` — Phase 1 goal and success criteria
- `.planning/STATE.md` — blockers (accountant review, ANAF app registration)
- `.claude/CLAUDE.md` — fixed technology stack and constraints

### Research
- `.planning/research/STACK.md` — stack versions and rationale
- `.planning/research/ARCHITECTURE.md` — architecture guidance
- `.planning/research/PITFALLS.md` — fiscal pitfalls (numbering, effective-dated rules)
- `.planning/research/FEATURES.md` — feature landscape
- `.planning/research/SUMMARY.md` — research summary

</canonical_refs>

<code_context>
## Existing Code Insights

Greenfield repository: no application code yet. No reusable assets or established patterns; Phase 1 scaffolds the pnpm monorepo (`apps/api`, `apps/mobile` later, `packages/contracts`, `packages/fiscal`).

### Integration Points
- ANAF public company-lookup API (endpoint and limits still to verify during research).

</code_context>

<specifics>
## Specific Ideas

User wants dialogue in Romanian. No other specific references.

</specifics>

<deferred>
## Deferred Ideas

- Import of SmartBill invoice history (v2+).
- Optional per-series yearly numbering reset.

</deferred>

---

*Phase: 1-Foundation & Master Data*
*Context gathered: 2026-12-15*
