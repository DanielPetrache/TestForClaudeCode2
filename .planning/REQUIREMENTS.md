# Requirements: Invoicing & Admin App for a Romanian PFA

**Defined:** 2026-12-14
**Core Value:** Issue legally valid fiscal invoices and send/receive them through RO e-Factura (SPV) reliably, so the user no longer needs to pay for SmartBill.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Base data

- [ ] **BASE-01**: User can authenticate in the app (secure account, biometric lock on mobile)
- [ ] **BASE-02**: User can configure the company profile (PFA, CUI, address, IBAN, VAT status periods with effective dates)
- [ ] **BASE-03**: User can create and edit clients with structured address (county, sector) and CUI autofill from the public ANAF API
- [ ] **BASE-04**: User can manage a services catalog (name, price, VAT rate)
- [ ] **BASE-05**: User can configure numbering series and seed the counter from SmartBill

### Invoices

- [ ] **INV-01**: User can create a draft invoice without a number
- [ ] **INV-02**: User can issue an invoice: gapless numbering, content frozen, impossible to modify after issue
- [ ] **INV-03**: System computes VAT and totals exactly (decimal, not float), supporting both non-VAT-payer and VAT-payer regimes
- [ ] **INV-04**: User can generate a correct fiscal PDF (Romanian diacritics ș/ț rendered correctly)
- [ ] **INV-05**: User can send the invoice by email
- [ ] **INV-06**: User can cancel an unsent invoice, with its number staying reserved
- [ ] **INV-07**: User can storno an issued or sent invoice
- [ ] **INV-08**: User can issue an advance invoice and settle it in the final invoice
- [ ] **INV-09**: User can record payments and see a derived payment status
- [ ] **INV-10**: Every fiscal action is recorded in an audit log

### e-Factura

- [ ] **EFAC-01**: User can connect the ANAF account through a web page (authorization with qualified certificate)
- [ ] **EFAC-02**: System generates valid CIUS-RO XML (non-VAT-payer and VAT-payer variants) and validates it before sending
- [ ] **EFAC-03**: User can manually send an invoice to SPV
- [ ] **EFAC-04**: User can see the submission status and ANAF errors in Romanian
- [ ] **EFAC-05**: System archives the XML and the signed ANAF response as soon as it exists
- [ ] **EFAC-06**: User can enable automatic sending (off by default, with a delay window)
- [ ] **EFAC-07**: A storno of a sent invoice is also sent to SPV
- [ ] **EFAC-08**: System warns before the ANAF authorization expires

### VAT readiness

- [ ] **TVA-01**: User can see turnover against the 395,000 lei ceiling, with alerts at 80% and 95%
- [ ] **TVA-02**: User has a wizard for switching to VAT payer that changes the regime from a given date

### Mobile app

- [ ] **MOB-01**: User can use the native app for clients, drafts, issuing, viewing and sharing PDFs
- [ ] **MOB-02**: Issuing requires explicit confirmation and uses an idempotency key so it cannot be duplicated

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Documents

- **DOC-01**: User can issue and email proformas (separate series, non-fiscal)
- **DOC-02**: User can issue and email receipts (cash only)

### e-Factura extras

- **EFAC-09**: System downloads and archives received invoices from SPV on a schedule
- **EFAC-10**: User sees the 5-working-day upload deadline countdown and gets push notifications for e-Factura results

### Automation

- **REC-01**: User can schedule recurring invoices
- **REC-02**: System sends automatic payment reminders for overdue clients

### Currency, design, languages

- **CUR-01**: User can issue documents in foreign currencies with the BNR rate fetched automatically
- **DES-01**: User can customize document design (logo, stamp, colors, extra info) and issue documents in multiple languages

### Expenses and reports

- **EXP-01**: User can record expenses and supplier payments, including photo scan (OCR) from the mobile app
- **REP-01**: User can see reports: sales, collections, overdue invoices, cash register, bank register
- **REP-02**: User can see financial data as charts

### Accounting

- **ACC-01**: User can export data to accounting software (Saga, WinMentor, Nexus)
- **ACC-02**: User can generate D406 SAF-T and tax declarations

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Stock management, delivery notes (avize), stock profitability | User sells services only |
| Multi-user, multi-company, subscriptions | Product decision undecided; only the data seam (`company_id`) is built |
| Editing or deleting issued invoices | Illegal for fiscal documents; correction goes through storno |
| Manual number override | Breaks gapless numbering |
| Fiscal cash register integration | Not needed for the stated use case |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| BASE-01 | Phase 3 | Pending |
| BASE-02 | Phase 1 | Pending |
| BASE-03 | Phase 1 | Pending |
| BASE-04 | Phase 1 | Pending |
| BASE-05 | Phase 1 | Pending |
| INV-01 | Phase 2 | Pending |
| INV-02 | Phase 2 | Pending |
| INV-03 | Phase 2 | Pending |
| INV-04 | Phase 2 | Pending |
| INV-05 | Phase 2 | Pending |
| INV-06 | Phase 2 | Pending |
| INV-07 | Phase 2 | Pending |
| INV-08 | Phase 5 | Pending |
| INV-09 | Phase 2 | Pending |
| INV-10 | Phase 2 | Pending |
| EFAC-01 | Phase 4 | Pending |
| EFAC-02 | Phase 4 | Pending |
| EFAC-03 | Phase 4 | Pending |
| EFAC-04 | Phase 4 | Pending |
| EFAC-05 | Phase 4 | Pending |
| EFAC-06 | Phase 4 | Pending |
| EFAC-07 | Phase 4 | Pending |
| EFAC-08 | Phase 4 | Pending |
| TVA-01 | Phase 5 | Pending |
| TVA-02 | Phase 5 | Pending |
| MOB-01 | Phase 3 | Pending |
| MOB-02 | Phase 3 | Pending |

**Coverage:**
- v1 requirements: 27 total
- Mapped to phases: 27
- Unmapped: 0 ✓

---
*Requirements defined: 2026-12-14*
*Last updated: 2026-12-14 after roadmap creation (traceability mapped)*
