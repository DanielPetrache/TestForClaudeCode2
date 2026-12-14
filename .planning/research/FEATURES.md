# Feature Research

**Domain:** Romanian invoicing and light business-admin app for a PFA (services only), SmartBill alternative, with RO e-Factura (ANAF SPV)
**Researched:** 2026-12-14
**Confidence:** MEDIUM overall. The legal picture is consistent across several Romanian tax-press sources and e-invoicing vendor pages. I could not read the primary legal texts (Cod Fiscal art. 319 and 330, OUG 120/2021, OUG 28/1999) or the ANAF code guide PDF directly. Competitor feature lists come from third-party comparison pages only, so treat them as LOW. Section 1 marks each rule HIGH, MEDIUM or LOW and lists what to confirm with an accountant before launch.

---

## 1. Legal and Regulatory Requirements (drives what "valid" means)

These rules shape the data model and state machine. They are not optional features.

### 1.1 Invoice content (Cod Fiscal art. 319 alin. 20) - MEDIUM

The article lists about 17 elements, and not all apply to every invoice. For a services-only PFA the relevant ones are:

| Element | Notes for this app |
|---------|--------------------|
| Unique sequential number, from one or more series | See 1.2 |
| Issue date, plus date of service or advance receipt if different | Keep both `issue_date` and `service/chargeable_date` |
| Supplier: name, address, CUI/CIF | PFA name format, e.g. "PFA Nume Prenume" |
| Customer: name, address, CUI/VAT code if a taxable person | B2C: CNP optional, and e-Factura uses 13 zeros when absent |
| Description of services, quantity, unit price excluding tax, discounts | Units of measure needed (ora, buc, luna, serviciu) |
| Taxable base per rate/exemption | |
| VAT rate and VAT amount, **expressed in lei** | Not shown for non-VAT payers (below) |
| Special mentions as applicable: "taxare inversa", "TVA la incasare", "autofactura", exemption basis, reference to earlier invoices | Model as a structured `mentions` list, not free text only |

Additional notes:

- **Non-VAT PFA (art. 310 small-enterprise exemption):** the invoice must not show VAT. Practitioner guides say to print an exemption mention (commonly "Neplatitor de TVA" with the art. 310 reference). I did not find the primary-text wording. **Confirm the exact mention with the user's accountant.**
- **Commercial-law mentions** (trade-register number, CUI, address) are normally printed on trader documents. A PFA registered at the Trade Register has an ORC-style number. This is not in art. 319 itself. Source: my background knowledge, LOW. Confirm.
- **Currency:** any currency is allowed, but VAT must be shown in lei at the rate valid on the chargeability date (art. 290). A foreign-currency invoice to a foreign B2B client with no VAT can be fully in that currency.
- **Signature and stamp:** not required. Keep them as an optional visual element (a later "design customization" item).
- **Issuance deadline (art. 319 alin. 16):** by the 15th of the month after the month of the service or advance. This applies regardless of VAT status. The app should surface "invoice due by" warnings.
- **Language:** primary Romanian. Multi-language documents are a later phase per PROJECT.md.

### 1.2 Series and numbering - MEDIUM

- The number must be sequential, unique, and based on one or more series (art. 319 alin. 20 lit. a). A series is required by the VAT Directive transposition.
- Numbering is an **internal regime** (OMFP 2634/2015). The issuer sets the procedure in a written decision naming who allocates numbers. For a one-person PFA that is the owner.
- The decision should state the first number of each series each year. Continuing across years or restarting is allowed if the sequence stays unique and sequential.
- Use **separate series per document type**: invoice (e.g. `FCT`), proforma (e.g. `PRF`, which must not break the invoice sequence), receipt (e.g. `CH`). Storno invoices normally use the invoice series. Whether a dedicated storno series is preferable is an accountant decision.
- **Gaps are only acceptable for correctly cancelled documents.** The cancelled invoice's copies are kept and its number is never reused.

Design implication: allocate numbers in a single database transaction at the moment of issue. Drafts have no fiscal number. Series are configurable, but a series cannot be edited or deleted once used.

### 1.3 Cancel vs storno (art. 330 Cod Fiscal) - MEDIUM

| Situation | Allowed action |
|-----------|----------------|
| Invoice issued but **not** sent to the client (and not uploaded to e-Factura) | **Cancel** (anulare): keep all copies, do not reuse the number, issue a new invoice. No fiscal consequence. |
| Invoice already sent to the client | **Storno**, one of two forms: (a) one new invoice repeating the original number/date with negative values plus the correct values, or (b) two invoices: a correct-values invoice plus a negative-values invoice referencing the original |
| Invoice already uploaded to RO e-Factura | The original is never edited or deleted. A storno/correction is issued and **also uploaded to e-Factura** |
| Who can correct | Only the issuer of the original invoice |

ANAF e-Factura representation is **inconsistent across sources**:

- ANAF's code guide: storno as an invoice with negative values, code 380, referencing the original through BT-25/BT-26. Code 384 is tied to art. 330 alin. 1 lit. b.
- Another source cites code 381 (credit note) for storno.
- To resolve in the e-Factura phase against the live CIUS-RO validator and the ANAF guide.

Design implication: once an invoice is auto-uploaded and accepted (`ok`), the buyer receives it, so the cancel option effectively ends at upload. The state machine is `Draft -> Issued -> (Sent/Uploaded) -> Stornoed`, with `Cancelled` reachable only from `Issued` before any send or upload.

### 1.4 RO e-Factura obligations - MEDIUM-HIGH

Verified across contapp.ro, lookuptax and Sovos. All three agree on the dates and scope below.

| Item | Rule |
|------|------|
| B2B (both parties established in RO) | Mandatory clearance since 1 Jul 2024. The e-Factura XML is the only valid invoice. |
| **PFA / ÎI / liberal professions with a CUI** | In scope since 1 Jan 2024. **The obligation does not depend on VAT status**, so a non-VAT PFA must upload. |
| B2C (customer is a natural person) | Reporting mandatory since 1 Jan 2025 (OUG 138/2024). Fines apply from 1 Jul 2025. Customer without a tax code or CNP gets `0000000000000` (13 zeros). Customer still gets a copy (PDF or paper) outside the system. |
| Suppliers identified only by CNP (no CUI) | Briefly mandatory from 15 Jan 2026, then **opt-in again from 1 Jun 2026 (Law 88/2026)**. Not relevant if the user's PFA has a CUI (confirm). Even exempt users need SPV access to download received invoices. |
| Upload deadline | **5 working days** from issue (OUG 89/2025, since 1 Jan 2026), and no later than 5 working days after the art. 319 issue deadline. It was 5 calendar days from 1 Jul 2024 to 31 Dec 2025. Applies to B2C too. |
| Excluded | Cash-register fiscal receipts (incl. those qualifying as simplified invoices), operations outside VAT scope, exports and out-of-RO supply places, intra-EU supply with a foreign VAT ID. An invoice issued for a fiscal receipt goes with code 751. |
| Foreign VAT-registered buyers | Domestic B2B invoices to non-established VAT-registered buyers must be uploaded from 1 Jan 2026. |
| Fines (issuer) | PFA/other taxpayers: 1,000-2,500 lei per breach. Large: 5,000-10,000. Medium: 2,500-5,000. |
| B2B outside system | 15% of invoice value, for issuer and for a buyer who books it. An invoice that should have been uploaded produces **no fiscal effect**: VAT not deductible, expense not deductible. |
| Format | UBL 2.1 (or CII), CIUS-RO 1.0.1 (BT-24), Schematron `ro16931-ubl-1.0.9` |
| Pipeline | `upload`, `uploadb2c`, `stareMesaj`, `listaMesajeFactura`, `descarcare`. Rate limit ~1,000 calls/min. No software accreditation regime. |
| Auth | Qualified digital certificate on ANAF SPV, or OAuth2 for platforms. SPV for e-Factura is separate from the CNP-based SPV. |
| Messages | List covers the last 1-60 days. XML and error files are kept online 60 days, then archived on request only. Archive the original XML with the Ministry signature yourself. PDF has no value at inspection. |
| Buyer-side message | RASP message lets a buyer reply to the seller. Buyers can file form 800 if the supplier did not upload. |
| Retention | Contapp cites 5 years from 1 July of the following year (art. 25 Legea 82/1991 as amended by Legea 36/2023). **Verify.** |

Conflicts and gaps to resolve:

- One source claimed art. 310 exempt firms may be outside e-Factura for some operations. Contapp and lookuptax say status-independent for PFAs with a CUI. **Assume obligated** and confirm with the accountant.
- Non-VAT supplier XML: VAT category code `O` ("not subject to VAT"), with VATEX-EU-O in BT-121 or the reason in BT-22, per the ANAF-based guide. Category `E` is for exemptions with a legal basis. Confirm against the validator.
- County and city formatting for the XML (Bucharest sector handling) is a known validation trap. Details belong in PITFALLS.

### 1.5 Receipts (chitanta) and cash rules - MEDIUM

- A chitanta proves a **cash** collection. It is not revenue (the invoice is). Bank-transfer and card payments are proved by bank statements, so a receipt is only needed for cash.
- **Cash from natural persons for services: OUG 28/1999 requires an electronic fiscal cash register** and a fiscal receipt. A chitanta cannot replace it unless the register is broken or an exception applies. A PFA that never takes cash is not required to own a register. The source says art. 2 exceptions do not cover typical services.
- **Cash from companies and PFAs (B2B):** chitanta is the usual document. Limit 5,000 lei per person per day (10,000 for cash-and-carry). Splitting to evade the cap is prohibited and fined at 25% of the excess, min. 500 lei (Legea 70/2015 as amended).
- **Cash from individuals:** 10,000 lei per person per day.
- Since 2026 PFAs must accept modern payment means. Check the applicability for professions.
- A PFA in simple bookkeeping (partida simpla) does not run a cash book (registru de casa). The user is in "sistem real", where the **registru-jurnal de incasari si plati** is the key record (from my background knowledge, LOW - confirm).

Design implication: receipts are optional documents linked to one or more invoices. Warn when recording cash from a B2C client ("needs a cash register / fiscal receipt") and when the daily cap would be exceeded. Never replace the fiscal receipt.

### 1.6 Proforma and advance invoices - MEDIUM

- A proforma is a **non-fiscal pre-invoice**. It has no tax effect and is not booked. Its series is separate from invoices. It cannot substitute an advance invoice. If the client pays against a proforma, the payment still needs an advance or final invoice.
- Mark proformas "document fara valoare fiscala". A proforma is not uploaded to e-Factura.
- **Advance invoice (factura de avans):** issued when an advance is received, with a mention of what it covers. The final invoice deducts the advance (negative line referencing the advance invoice). Quite common for services. Rules differ once VAT applies.

### 1.7 VAT-readiness (user is non-VAT now, VAT later) - MEDIUM

- **Rates:** standard 21% and one reduced 11% since 1 Aug 2025 (Legea 141/2025). Store rates as effective-dated data, never as constants. Most services are 21%.
- **Small-enterprise exemption ceiling:** 395,000 lei turnover (since 1 Sep 2025, OG 22/2025). It is computed on invoiced amounts, not collected ones. Exceeding it triggers a mandatory VAT registration request.
- **Non-VAT invoices cannot show VAT** (art. 310). Once registered, VAT shows on every invoice, and the company needs an effective-dated VAT status so old invoices stay correct.
- **VAT on cash receipts (TVA la incasare):** optional scheme, ceiling 5,000,000 lei for 2026.
- **VAT category codes** needed for e-Factura: S (standard), Z, E (exempt), O (not subject), AE (reverse charge).

---

## 2. Feature Landscape

### Table Stakes (Users Expect These)

Missing any of these means the app cannot replace SmartBill.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Issuer profile (PFA data, IBAN(s), logo-ready, VAT status with effective dates) | Appears on every document | LOW | Effective-dated VAT status is essential for the later switch |
| Client management (B2B, B2C, foreign) | Core of every invoicing tool | LOW | Structured address (county ISO code, city, street) because e-Factura validation needs it |
| **CUI autofill from ANAF public API** | Every Romanian competitor offers it, and it prevents wrong customer data in e-Factura | LOW-MED | ANAF has a free public VAT/company lookup. Check availability, rate limits and terms |
| Services catalog (items, unit, default price, VAT category) | Faster invoices | LOW | No stock. Services only |
| Invoice draft, edit while draft, issue (locks) | Matches "edit while draft" requirement | MEDIUM | Issued invoices become immutable. Corrections only via storno |
| Series and sequential numbering | Legal requirement | MEDIUM | Transactional allocation, per-doc-type series, no gaps except cancelled |
| Cancel and storno | Legal requirement and PROJECT.md | MEDIUM-HIGH | State machine in 1.3. Storno must link to the original and upload to e-Factura |
| Fiscal PDF generation with correct Romanian content | Legal requirement | MEDIUM | VAT in lei, exemption mention, mentions list. Decide PDF library early |
| Email invoice to client with PDF | Every competitor | LOW-MED | Delivery log, resend, copy to self |
| Proforma issue, email, convert to invoice | PROJECT.md v1 | LOW-MED | Separate series, non-fiscal watermark |
| Receipt (chitanta) issue and email | PROJECT.md v1 | LOW-MED | Own series, linked to invoice(s), cash only, cap warnings |
| Payment tracking per invoice (unpaid, partial, paid, overdue) | Users need to know who owes them | MEDIUM | Payment records can exist without a receipt (bank transfer) |
| Document list with search and filters, status badges | Daily use | LOW | |
| **e-Factura: build CIUS-RO UBL XML** | Core value | HIGH | Non-VAT and VAT variants, correct category codes, B2C zeros |
| **e-Factura: upload, poll status, show errors, retry** | Core value | HIGH | Handle `nok` errors, store the Ministry-signed XML |
| e-Factura: automatic upload on issue, plus manual upload | PROJECT.md v1 | MEDIUM | Toggle per setting. Needs a job queue for retries |
| **e-Factura: download received invoices** | PROJECT.md v1. Also required for the user's own deductions | MEDIUM-HIGH | Poll `listaMesajeFactura`, download, parse, render, archive |
| Upload-deadline tracker (5 working days) | Fines of 1,000-2,500 lei per breach | MEDIUM | Needs the Romanian public-holiday calendar for working days |
| Original XML + signature archive | The XML is the legal original. ANAF only keeps 60 days online | LOW-MED | Immutable storage plus backups |
| Mobile app (native) with login and backend sync | PROJECT.md constraint | HIGH | Issue and view on the phone. Web client later from the same API |
| Audit trail and immutability of issued documents | Needed in an inspection | MEDIUM | Append-only events |
| Data export (CSV and PDFs) | Avoid lock-in, accountant handover | LOW-MED | Registru-jurnal export is a differentiator below |
| Duplicate document and reuse as template | Repeat clients are the norm for a freelancer | LOW | Cheap, high value |

### Differentiators (Competitive Advantage)

SmartBill is generic. This app is for one PFA, so the edge is fit and cost, not breadth.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **VAT ceiling tracker (395,000 lei)** with alerts | The user plans to become a VAT payer. Missing the ceiling has real fiscal consequences | MEDIUM | Computed from issued invoices per art. 310 rules. Exact counting rules (which operations count) need accountant sign-off |
| **VAT switch wizard** (non-VAT to VAT on a date) | Directly serves the stated plan | MEDIUM | Effective-dated status, rates, new invoice layout, e-Factura categories |
| Push notifications for e-Factura outcomes and new received invoices | Phone-first. Competitors rely on email or web | LOW-MED | Needs the polling worker plus a push service |
| Upload-deadline countdown per invoice | Avoids fines | LOW-MED | Reuses the working-days calendar |
| Registru-jurnal de incasari si plati export | Fits "sistem real" PFA and eases accountant work | MEDIUM | Confirm the format with the accountant |
| One-tap "invoice again" and quick mobile invoice | Faster than SmartBill's mobile flow | LOW | Strong mobile fit |
| Direct ANAF integration, no paid intermediary | The whole cost goal | HIGH | There is no accreditation regime, but certificate/OAuth setup is the hard part. Weigh against STACK findings |
| Cash-rule guardrails (B2C cash warning, 5k/10k caps) | Compliance help competitors rarely show | LOW | Warnings only, no blocking |
| Recurring invoices (scheduled) | Core retainer workflow | MEDIUM | PROJECT.md later phase |
| Automatic payment reminders | Cuts chasing time | MEDIUM | PROJECT.md later phase. Needs outbound email and a scheduler |
| Multi-currency with BNR rate | Common for freelancers with foreign clients | MEDIUM | Later phase, but store currency and rate fields from day one |
| Expense recording with receipt photo (OCR) | SmartBill iOS has photo capture | HIGH | PROJECT.md later phase |
| Bank statement import and reconciliation | FGO's headline feature | HIGH | Start with CSV/MT940, not live bank APIs |
| Dashboards and reports (sales, collections, overdue) | Competitor parity | MEDIUM | PROJECT.md later phase |
| Accounting export (Saga, WinMentor, Nexus) | Accountant handover | MEDIUM-HIGH | Per-target format work. Later |
| Document design customization | Branding | LOW-MED | Later |
| Multi-language documents | Foreign clients | MEDIUM | Later |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Edit or delete issued invoices | "Fix a typo quickly" | Breaks legal immutability and numbering. Invoice may already be in e-Factura | Draft editing only, then cancel (if unsent) or storno |
| Manual number override or number reuse | Users want to fill gaps | Illegal gaps and duplicates, e-Factura duplicate rejection | Transactional auto-numbering, cancelled numbers stay used |
| Stock, delivery notes (avize), inventory | SmartBill and Oblio bundle them | Out of scope. Services only | Omit entirely |
| Full double-entry accounting, ledgers, D406 SAF-T, tax declarations in v1 | SmartBill Conta parity | Large scope, high legal risk | Export to accounting tools. Revisit later |
| Paid third-party e-Factura intermediary | Faster to ship | Defeats the cost goal and adds a dependency | Direct ANAF API integration |
| Fiscal cash-register (casa de marcat) integration or issuing fiscal receipts | "Complete" cash handling | Hardware certification and fiscal law | Warn, tell the user to use their own register |
| Online card payments and payment links in v1 | Convenience | Payment processor compliance and fees | Show IBAN on documents. Revisit with a product decision |
| Multi-user, multi-company, subscription billing | Product ambitions | Multi-tenant complexity not needed now | Single-user, single-company. Keep `company_id` in the schema |
| E-Transport, avize e-Transport | Competitor checklist | Goods only | Omit |
| Auto-computing taxes and contributions (D212, CASS/CAS) as authoritative | Attractive to PFAs | Wrong numbers have fiscal consequences, rules change yearly | At most informational estimates, later, clearly disclaimed |
| Invoice via non-ANAF e-invoice networks (Peppol) | "International" | RO e-Factura is the national requirement | Omit |
| Signature/stamp as a legal requirement | Legacy habit | Not required | Optional visual only |

---

## 3. Feature Dependencies

```
Issuer profile (CUI, address, VAT status effective-dated)
    └──requires──> Client management (structured address, CUI autofill)
                       └──requires──> Services catalog
                                          └──requires──> Invoice draft/issue
                                                             ├──requires──> Series + transactional numbering
                                                             ├──requires──> Fiscal PDF
                                                             │                  └──enhances──> Email send
                                                             ├──requires──> UBL CIUS-RO XML builder
                                                             │                  └──requires──> e-Factura upload + status
                                                             │                                     ├──requires──> ANAF auth (cert/OAuth)
                                                             │                                     ├──enhances──> Auto-upload, deadline tracker
                                                             │                                     └──requires──> XML+signature archive
                                                             └──requires──> Payment tracking
                                                                                └──enhances──> Receipt (chitanta)
Cancel / Storno ──requires──> Invoice issue + e-Factura upload (storno must also upload)
Proforma ──requires──> Own series
Proforma ──enhances──> Invoice (convert)
Advance invoice ──enhances──> Final invoice (negative reference lines)
Received invoices ──requires──> ANAF auth + message polling
Deadline tracker ──requires──> Romanian public-holiday calendar
VAT ceiling tracker ──requires──> Issued invoices with chargeable dates
VAT switch wizard ──requires──> Effective-dated VAT status + rate tables
Multi-currency + BNR ──requires──> Currency/rate fields in schema (store from day one)
Recurring invoices ──requires──> Invoice templates + scheduler
Payment reminders ──requires──> Payment tracking + outbound email
Accounting export ──requires──> Stable invoice, payment and expense data
```

### Dependency Notes

- **e-Factura requires structured data from the start.** The XML needs county ISO codes, category codes, and unit codes. Retrofitting free-text addresses is painful.
- **Storno requires e-Factura.** A storno of an uploaded invoice is itself an uploaded document, so the storno flow cannot be finished before upload exists. Plan storno in the same phase as upload, or ship storno for non-uploaded invoices first.
- **Effective-dated VAT status** is the cross-cutting dependency that makes "VAT later" cheap. Add it in the first schema.
- **Currency and exchange-rate fields** should exist in the first schema even though the feature is a later phase.
- **Cancel conflicts with auto-upload.** If auto-upload runs on issue, the cancel window is zero. Offer a short "hold before upload" option, or accept storno only.

---

## 4. MVP Definition

### Launch With (v1)

Aligned with PROJECT.md: full invoicing plus e-Factura.

- [ ] Issuer profile, client management with CUI autofill, services catalog - base data for every document
- [ ] Draft/issue invoice with series and transactional numbering - legal core
- [ ] Fiscal PDF and email send - delivery
- [ ] Cancel and storno - legal requirement and v1 scope
- [ ] Proforma and receipt (with convert-to-invoice and payment linking) - v1 scope
- [ ] Payment tracking and overdue status - needed to make receipts meaningful
- [ ] e-Factura: XML build, upload (manual + auto), status polling, error display, archive - core value
- [ ] e-Factura: download received invoices - v1 scope
- [ ] Upload-deadline tracker with holiday calendar - avoids fines
- [ ] Effective-dated VAT status in the model, VAT invoices supported - "VAT built in from the start"
- [ ] Native mobile app on the shared backend - platform constraint
- [ ] Audit trail, immutable issued documents - inspection safety

### Add After Validation (v1.x)

- [ ] VAT ceiling tracker and VAT switch wizard - once real invoices flow
- [ ] Advance invoices and final-invoice deduction - first real advance case
- [ ] Push notifications - when polling is stable
- [ ] Registru-jurnal export - once the accountant confirms the format
- [ ] Multi-currency with BNR rate and multi-language documents - first foreign client
- [ ] Recurring invoices and automatic payment reminders - PROJECT.md later phase

### Future Consideration (v2+)

- [ ] Expense recording and OCR - needs a separate pipeline
- [ ] Bank import and reconciliation - CSV first
- [ ] Reports and dashboards - after data volume exists
- [ ] Accounting-software exports (Saga, WinMentor, Nexus) - per-target effort
- [ ] Document design customization
- [ ] SAF-T D406 and tax declarations - product decision pending
- [ ] Multi-user, multi-company, subscriptions - only if it becomes a product

---

## 5. Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Issuer profile, clients, catalog | HIGH | LOW | P1 |
| Invoice issue + numbering + immutability | HIGH | MEDIUM | P1 |
| Fiscal PDF + email | HIGH | MEDIUM | P1 |
| e-Factura XML + upload + status | HIGH | HIGH | P1 |
| e-Factura received invoices | HIGH | MEDIUM-HIGH | P1 |
| Cancel + storno | HIGH | MEDIUM-HIGH | P1 |
| Proforma + receipt | MEDIUM | LOW-MEDIUM | P1 |
| Payment tracking | HIGH | MEDIUM | P1 |
| Deadline tracker + holiday calendar | HIGH | MEDIUM | P1 |
| Effective-dated VAT status | HIGH | LOW (if early) | P1 |
| Mobile app with backend | HIGH | HIGH | P1 |
| CUI autofill (ANAF) | MEDIUM | LOW-MED | P1 |
| VAT ceiling tracker + switch wizard | HIGH | MEDIUM | P2 |
| Advance invoices | MEDIUM | MEDIUM | P2 |
| Push notifications | MEDIUM | LOW-MED | P2 |
| Registru-jurnal export | MEDIUM | MEDIUM | P2 |
| Multi-currency + BNR | MEDIUM | MEDIUM | P2 |
| Recurring + reminders | MEDIUM | MEDIUM | P2 |
| OCR expenses | MEDIUM | HIGH | P3 |
| Bank reconciliation | MEDIUM | HIGH | P3 |
| Reports and dashboards | MEDIUM | MEDIUM | P3 |
| Accounting export | LOW-MED (personal use) | MEDIUM-HIGH | P3 |
| Design customization, multi-language | LOW | LOW-MED | P3 |

**Priority key:** P1 = must have for launch, P2 = should have, add when possible, P3 = future consideration.

---

## 6. Competitor Feature Analysis

All competitor data comes from third-party comparison pages and app-store listings (LOW confidence). Verify on vendor sites before using in marketing or pricing decisions.

| Feature | SmartBill | Oblio | FGO | Our Approach |
|---------|-----------|-------|-----|--------------|
| Invoices, proforma, receipts | Yes (also waybills, stock via add-ons) | Yes (invoices, receipts, waybills) | Yes | v1: invoice, proforma, receipt. No waybills |
| RO e-Factura | Yes. Auto-send on higher tier, manual on entry tier | Yes | Yes (plus e-Transport) | v1 core, direct ANAF integration |
| Recurring invoices | Higher tier | Unconfirmed | Unconfirmed | v1.x |
| Bank reconciliation | Not confirmed | Not confirmed | Headline feature | v2 (CSV first) |
| REGES (employee registry) | No | No | Yes, native | Out of scope |
| Mobile app | iOS (e-Factura send, expense photo) | Not confirmed | iOS app | Native, mobile-first |
| API and integrations | Shop plugins, API | Public API (rate-limited), shop plugins | eMAG, banks, Saga | Not in v1 |
| Multi-company | One subscription per company | Unlimited users | One subscription per company | Single company, schema-ready |
| Pricing (indicative, unverified) | From about 5.84 EUR/mo + VAT | About 29 EUR/yr | About 15 lei/mo + VAT | Free for the owner, only hosting cost |

---

## 7. Open Questions for the Accountant or Primary Sources

1. Exact mention required on a non-VAT (art. 310) PFA invoice.
2. Trade-register/ORC number requirement on PFA invoices.
3. Whether storno uses the invoice series or its own, and the correct ANAF code (380 vs 381 vs 384) for a storno.
4. Which turnover counts toward the 395,000 lei ceiling for a services-only PFA.
5. Whether the user's PFA must file D406 SAF-T (decides if the "later" bucket is truly later).
6. Retention period for issued invoices and the XML archive (5 years cited by one source).
7. Whether a chitanta is ever valid for the user's actual B2C cash receipts, or only B2B.
8. Whether OAuth2 app registration needs the user's own qualified certificate (affects STACK).

## Sources

- [Contapp: e-Factura pentru PFA 2026](https://contapp.ro/blog/e-factura/) (MEDIUM, practitioner source, cites OUG 89/2025, Law 88/2026, OUG 138/2024)
- [Contapp: Facturarea la PFA](https://contapp.ro/blog/facturarea-pentru-pfa-si-profesiile-liberale/) (MEDIUM, art. 319, art. 330, OMFP 2634/2015, proforma and receipt rules)
- [Contapp: Plafoane numerar](https://contapp.ro/blog/plafoane-plati-numerar-incasari-numerar/) (MEDIUM, Legea 70/2015)
- [LookupTax: RO e-Factura](https://lookuptax.com/docs/einvoicing/ro-efactura-einvoicing-romania) (MEDIUM, scope, dates, API, fines)
- [Sovos: Romania B2B and B2C e-invoicing clarifications for 2026](https://sovos.com/regulatory-updates/vat/romania-b2b-and-b2c-e-invoicing-clarifications-for-2026/) (MEDIUM, OUG 89/2025)
- [Fiscalitatea: e-Factura, cand poate fi anulata factura](https://www.fiscalitatea.ro/e-factura-cand-poate-fi-anulata-factura-intocmita-in-mod-eronat-23575/) (MEDIUM, art. 330)
- [InfoTVA: pot fi emise facturi cu chitanta catre persoane fizice](https://infotva.manager.ro/articole/studii-de-caz/pot-fi-emise-facturi-cu-chitanta-catre-persoanele-fizice-pentru-sumele-de-pana-in-10000-lei-sau-este-obligatorie-casa-de-marcat-22588.html) (MEDIUM, OUG 28/1999, March 2023, may be dated)
- [Contabilul: PFA care incaseaza numerar de la persoane fizice](https://contabilul.manager.ro/a/29971/pfa-care-incaseaza-numerar-de-la-persoane-fizice-atentie-la-obligatia-utilizarii-casei-de-marcat.html) (MEDIUM)
- [ANAF: Ghid cod facturi v2.9](https://static.anaf.ro/static/10/Anaf/Informatii_R/Ghid%20cod%20facturi_final%20v2.9.pdf) (HIGH source, but not directly read: the PDF was unreadable here, so its content was taken from search summaries)
- [ANAF: OG 22/2025](https://static.anaf.ro/static/10/Anaf/legislatie/OG_22_2025.pdf) (HIGH source, VAT ceiling; known only from search summaries)
- [DLA Piper: revised VAT rates from 1 Aug 2025](https://www.dlapiper.com/insights/publications/indirect-tax-monthly-alert-series/2025/monthly-indirect-tax-alert---summer-2025/revised-vat-rates-came-into-effect-on-august-1-2025) and [EY tax alert, July 2025](https://www.ey.com/en_ro/technical/tax-alerts/ey-tax-alert-10-july-2025) (MEDIUM)
- Competitor data: TaxDome comparison pages, App Store listings, eMAG marketplace FGO page (LOW)

---
*Feature research for: Romanian PFA invoicing and e-Factura app*
*Researched: 2026-12-14*
