# Roadmap: BusinessHelper

## Overview

The goal is to replace a paid SmartBill subscription with a fiscal-grade invoicing app for a single-user, services-only Romanian PFA. The journey follows the dependency chain of the domain. First comes a trustworthy master-data and fiscal foundation (company profile with effective-dated VAT status, clients, catalog, series). On top of it sits the invoice engine, which owns legal truth: gapless numbering, immutable issued invoices, exact decimal VAT math, fiscal PDF, email, cancel and storno. The native mobile app then puts that engine in the user's hands. RO e-Factura outbound (CIUS-RO XML, ANAF authorization, SPV submission, archive, automation) follows, delivering the core value. The last phase prepares the move to VAT-payer status (ceiling tracker, switch wizard) and adds advance invoicing.

External lead time: ANAF developer-app registration for e-Factura OAuth should be started in parallel with Phase 1, because Phase 4 cannot go live without it.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Foundation & Master Data** - Owner-only API with company profile, effective-dated VAT status, clients, services catalog and numbering series
- [ ] **Phase 2: Invoice Engine & Fiscal PDF** - Draft, issue, cancel and storno invoices with gapless numbering, exact VAT math, fiscal PDF, email, payments and audit log
- [ ] **Phase 3: Mobile App** - Native app with biometric lock for clients, drafts, confirmed issuing, and viewing and sharing PDFs
- [ ] **Phase 4: e-Factura Outbound** - Connect ANAF, generate and validate CIUS-RO XML, send to SPV, track status, archive responses, optional auto-send
- [ ] **Phase 5: VAT Readiness & Advance Invoicing** - Turnover-ceiling tracker, VAT-payer switch wizard, and advance invoices settled in the final invoice

## Phase Details

### Phase 1: Foundation & Master Data
**Goal**: The owner's company, clients, services catalog and numbering series exist as trustworthy, effective-dated master data behind an owner-only API, on the fiscal foundation (company-scoped schema, decimal money handling, job/outbox runner, dated fiscal rules, audit table, deploy skeleton) that every later phase builds on.
**Depends on**: Nothing (first phase)
**Requirements**: BASE-02, BASE-03, BASE-04, BASE-05
**Success Criteria** (what must be TRUE):
  1. User can save and update the company profile (PFA identity, CUI, address, IBAN) and define VAT status periods with effective dates, and the regime in force on any given date can be read back correctly
  2. User can create and edit clients with a structured address (county, and sector for Bucharest), and entering a CUI autofills the client's details from the public ANAF API
  3. User can create and manage a services catalog where each service has a name, price and VAT rate
  4. User can configure numbering series and seed the counter from SmartBill's last issued number, so the next issued invoice continues the existing sequence
**Plans:** 10/10 plans executed

Plans:
**Wave 1**
- [x] 01-01-PLAN.md — Package legitimacy gate: owner approves the pinned dependency list (wave 1, checkpoint)

**Wave 2** *(blocked on Wave 1 completion)*
- [x] 01-02-PLAN.md — Tracer: pnpm workspace, embedded-Postgres test harness, /health + /ready end to end on a migrated live database (wave 2)

**Wave 3** *(blocked on Wave 2 completion)*
- [x] 01-03-PLAN.md — Owner access: seed CLI, login with 15-minute JWT, protected /v1 scope with module stubs, route-auth, tenancy and log-redaction guards (wave 3)
- [x] 01-04-PLAN.md — Pure `@bh/fiscal` library: decimal money, ro-text, CUI/CNP/IBAN, VAT resolvers, number format, client diff (wave 3)

**Wave 4** *(blocked on Wave 3 completion)*
- [x] 01-05-PLAN.md — Append-only audit trail, refresh-token rotation, pg-boss transactional outbox (wave 4)

**Wave 5** *(blocked on Wave 4 completion)*
- [x] 01-06-PLAN.md — Company profile, effective-dated VAT status periods with fiscal lock, dated VAT rates, bank accounts (wave 5)
- [x] 01-07-PLAN.md — ANAF public CUI lookup: port, mapper, throttled adapter, lookup route (wave 5)

**Wave 6** *(blocked on Wave 5 completion)*
- [x] 01-08-PLAN.md — Clients: three types, structured address, encrypted CNP, ANAF verify and diff-and-confirm (wave 6)

**Wave 7** *(blocked on Wave 6 completion)*
- [x] 01-09-PLAN.md — Services catalog, numbering series seeded from SmartBill, allocateNumber, [BLOCKING] live schema apply (wave 7)

**Wave 8** *(blocked on Wave 7 completion)*
- [x] 01-10-PLAN.md — Docker Compose deploy skeleton, gpg-encrypted backup (key kept outside the backup destination) and decrypting tested restore (wave 8, Docker checkpoint)

Note: the account and session mechanism that makes this API owner-only is built here as a prerequisite for every endpoint. BASE-01 is verified end to end in Phase 3, when the user signs in and unlocks the app with biometrics on the device.

### Phase 2: Invoice Engine & Fiscal PDF
**Goal**: User can issue legally valid fiscal invoices that are numbered without gaps, frozen at issue, computed exactly under either VAT regime, rendered as a correct Romanian PDF and emailed, with every fiscal action traceable.
**Depends on**: Phase 1
**Requirements**: INV-01, INV-02, INV-03, INV-04, INV-05, INV-06, INV-07, INV-09, INV-10
**Success Criteria** (what must be TRUE):
  1. User can create a draft invoice that has no number and edit it freely, then issue it and receive the next number in its series with no gaps or duplicates, even if the request is repeated or concurrent; an issued invoice's content cannot be modified or deleted
  2. Totals and VAT are exact to the ban for both the non-VAT-payer and VAT-payer regimes, using the rates and status in force on the issue date
  3. User can generate a fiscal PDF of an issued invoice with Romanian diacritics (ș, ț) rendered correctly, and send it to the client by email
  4. User can cancel an unsent invoice with its number staying reserved, and can storno an issued or sent invoice, producing a linked correction document
  5. User can record payments against an invoice and see a derived payment status, and every fiscal action (issue, cancel, storno, send, payment) appears in an audit log
**Plans**: TBD

### Phase 3: Mobile App
**Goal**: User can run day-to-day invoicing from a native phone app, protected by biometric lock, where issuing is deliberate and can never be duplicated.
**Depends on**: Phase 2
**Requirements**: BASE-01, MOB-01, MOB-02
**Success Criteria** (what must be TRUE):
  1. User can sign in to the native app and, on later opens, must unlock it with biometrics before any data is shown
  2. User can create and edit clients, and create and edit invoice drafts, from the app
  3. User sees the server-computed totals preview and must explicitly confirm before an invoice is issued
  4. A double-tap, retry or flaky-network resend while issuing never produces a duplicate invoice or a skipped number
  5. User can view an issued invoice's PDF in the app and share it from the phone
**Plans**: TBD
**UI hint**: yes

### Phase 4: e-Factura Outbound
**Goal**: User can send issued invoices to ANAF SPV through RO e-Factura reliably, see exactly what happened to each one, and keep a safe archive of everything ANAF returns.
**Depends on**: Phase 3
**Requirements**: EFAC-01, EFAC-02, EFAC-03, EFAC-04, EFAC-05, EFAC-06, EFAC-07, EFAC-08
**Success Criteria** (what must be TRUE):
  1. User can connect their ANAF account from a web page using their qualified certificate, and is warned well before the authorization expires
  2. For an issued invoice the system produces CIUS-RO XML in the correct variant (non-VAT-payer or VAT-payer) and validates it before sending; an invalid XML is blocked with a clear explanation instead of being submitted
  3. User can manually send an issued invoice to SPV and see its submission status and any ANAF errors in Romanian, and can re-send once the cause is fixed
  4. As soon as ANAF responds, the system archives the submitted XML and the signed ANAF response, and the user can retrieve them for any sent invoice
  5. User can enable automatic sending (off by default, with a delay window before submission), and a storno of an already-sent invoice is also sent to SPV
**Plans**: TBD
**UI hint**: yes

### Phase 5: VAT Readiness & Advance Invoicing
**Goal**: User can see when VAT registration is approaching, switch the business to VAT-payer status from a chosen date without breaking existing records, and bill in advance with the advance settled in the final invoice.
**Depends on**: Phase 4
**Requirements**: TVA-01, TVA-02, INV-08
**Success Criteria** (what must be TRUE):
  1. User can see current turnover against the 395,000 lei ceiling and receives alerts at 80% and 95% of it
  2. User can run a wizard that switches the company to VAT payer from a given date, after which invoices issued from that date use the VAT-payer regime (including the VAT-payer e-Factura variant) while earlier invoices remain unchanged
  3. User can issue an advance invoice and later settle it in the final invoice, with totals, VAT and the reference to the advance correct on the PDF and in the e-Factura XML
**Plans**: TBD
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Master Data | 10/10 | In Progress | - |
| 2. Invoice Engine & Fiscal PDF | 0/TBD | Not started | - |
| 3. Mobile App | 0/TBD | Not started | - |
| 4. e-Factura Outbound | 0/TBD | Not started | - |
| 5. VAT Readiness & Advance Invoicing | 0/TBD | Not started | - |
