# Pitfalls Research

**Domain:** Romanian invoicing / administration app with RO e-Factura (ANAF SPV) integration, for a single non-VAT PFA (sistem real) that may become a VAT payer, mobile-first with a backend
**Researched:** 2026-12-14
**Confidence:** MEDIUM. The fiscal and e-Factura facts come mostly from Romanian accounting portals, news and third-party client libraries. ANAF primary pages were only partly reachable. Items marked `[VERIFY]` must be confirmed with an accountant or ANAF primary text before they become requirements.

**Confidence tags used below:** `[HIGH]` = official ANAF/EU page or multiple consistent sources. `[MED]` = several secondary sources agree. `[LOW]` = single source, vendor claim or my own domain knowledge, not verified in this research.

**Phase naming note:** No ROADMAP exists yet. "Phase" below refers to this suggested sequence. Rename when the roadmap is created.

| Ref | Suggested phase |
|-----|-----------------|
| P1 | Fiscal core: company/client model, money and VAT engine, series and numbering, issue lifecycle, immutability |
| P2 | Documents: invoice/proforma/receipt/storno, PDF, email |
| P3 | e-Factura: UBL/CIUS-RO generation, validation, OAuth, submit, status, download received, archive |
| P4 | Mobile app and API hardening (auth, idempotency, offline) |
| P5+ | Later: BNR multi-currency, recurring, reminders, expenses/OCR, reports, accounting export, SAF-T |

---

## Critical Pitfalls

### Pitfall 1: Invoice numbers allocated at draft time, from a DB auto-increment, or without a transaction

**What goes wrong:**
Drafts consume numbers. A deleted draft or rolled-back transaction leaves a hole in the series. Two concurrent "issue" requests (double-tap on mobile, retry after a timeout, web plus mobile) get the same number or skip one. A hole or a duplicate in the series is exactly what an ANAF inspector, the D394 invoice range, and SAF-T D406 later all look for.

**Why it happens:**
Developers model `invoice.number` like a primary key and reuse DB sequences. Postgres `SEQUENCE`/`AUTO_INCREMENT` are deliberately not gap-free: a rolled-back transaction burns the value. Romanian rules require the number or series to be sequential and fixed by the entity (internal numbering decision, OMFP 2226/2006 annex referenced by Romanian guides) `[MED]`. Art. 319 requires a unique invoice identifier `[MED]`. The explicit "no gaps" wording was not found in art. 319 itself, but a gap is still an audit red flag. Treat it as a hard invariant.

**How to avoid:**
- A draft has no number. The number is assigned in the same DB transaction that flips the status draft to issued (`SELECT ... FOR UPDATE` on a `series` row holding `next_number`, or a counter table updated with row lock). Never use a DB sequence for fiscal numbers.
- Unique constraint `(company_id, series_id, number)`.
- Per-series counters, with year-aware series if the user chooses to reset each year. Make this a user-configurable series property from day one.
- Issuing is idempotent: the client sends an idempotency key, and a retry returns the already-issued invoice, not a new one.
- Cancelled or voided documents keep their number and appear as "anulată" in the series. Never delete or renumber.
- Seed the first number explicitly during SmartBill cutover (see Pitfall 14).

**Warning signs:**
Tests that create-then-delete drafts and then check numbers. Any code path with `number = max(number)+1` outside a locked transaction. A numbering function callable from the client.

**Phase to address:** P1 (design and concurrency test), re-verified in P4 (mobile retries).

---

### Pitfall 2: Issued invoices are not immutable snapshots

**What goes wrong:**
After issue, the user edits the client (new address, renamed company), the company profile (logo, address, VAT status) or a VAT rate setting, and old invoices re-render differently. The PDF regenerated next year no longer matches the XML that went to ANAF. "Edit while draft" is implemented as a flag check in the UI only.

**Why it happens:**
Invoices are stored relationally (`invoice.client_id` joined at render time) as in a CRUD app.

**How to avoid:**
- At issue, freeze a full snapshot: seller identity, buyer identity and address, line items, unit prices, VAT rate and category per line, totals, currency, exchange rate, payment terms, legal notes, and template version. Render PDF/XML from the snapshot only.
- DB-level enforcement: reject UPDATE/DELETE on issued rows (trigger or a separate append-only table), not just the API layer.
- Store the generated XML bytes and the PDF bytes (with SHA-256) at issue time. Regenerating later is for display only, never a replacement.
- The only "changes" after issue are new documents: storno, credit note (381), corrective (384), or payment records.

**Warning signs:**
The invoice PDF endpoint joins to `clients`. Changing a client's name changes an old PDF. No `issued_snapshot` column or table.

**Phase to address:** P1.

---

### Pitfall 3: Conflating "issued" with "sent to e-Factura", and mishandling rejection

**What goes wrong:**
Teams model one status (`sent`) and cannot represent: uploaded and awaiting ANAF processing, rejected with errors, validated and delivered. A rejected invoice is wrongly stornoed (burning another number) or abandoned silently. An accepted invoice is "fixed" by editing and re-uploading, creating a second valid invoice at ANAF.

**Why it happens:**
The API is asynchronous: `upload` returns an upload index, and the result appears later via `stareMesaj`, then `listaMesajeFactura` and `descarcare`. A synchronous mental model ignores this.

**Facts:**
- A rejected e-invoice is treated as not transmitted: correct it in the software, keep the same number and series, and re-send within the deadline. No storno is needed `[MED]`.
- A validated invoice can no longer be deleted, cancelled or modified in the system `[MED]`. Correction is by storno/credit/corrective document.
- Since 16 Jan 2024 ANAF rejects exact duplicates, but only if the XML content is byte-identical `[MED]`. A tiny difference (missing series, different timestamp) can produce two accepted documents. Never rely on ANAF dedupe.

**How to avoid:**
- Two orthogonal state machines: fiscal state (`draft`, `issued`, `cancelled`) and transmission state (`not_sent`, `uploading`, `awaiting_result`, `rejected`, `validated`, `error_transient`).
- Persist `id_incarcare` (upload index) atomically with the request. Before any retry, query `stareMesaj` for the stored index. Re-uploading is allowed only from `rejected` or when no upload index exists.
- On rejection, store the full ANAF error list, surface the plain-language reason in the UI, and allow "fix and resend" under the same number (editing only the fields that caused the error, with an audit log. This is the one sanctioned change to an issued but never-validated invoice). Decide this policy explicitly in P1 or P3.
- Keep the exact XML bytes sent for each attempt.

**Warning signs:**
A single boolean `sent_to_anaf`. No table of transmission attempts. Retry logic that re-generates XML and POSTs without checking status.

**Phase to address:** P3 (state design must be agreed in P1 so the schema supports it).

---

### Pitfall 4: Wrong 5-day deadline logic

**What goes wrong:**
The app warns or auto-sends on the wrong day, or lets invoices miss the window silently. Fines: 1,000 to 2,500 lei for individuals/small entities; B2B non-transmission also carries a 15% of invoice value fine `[MED]`.

**Why it happens:**
The rule changed. Through 2025 it was 5 calendar days. From 1 Jan 2026 (OUG 89/2025) it is 5 working days from the issue date `[MED]`, applying to B2B and B2C. Many blogs, ERP docs and older code still say calendar days. Counting starts the working day after issue, and weekends and legal holidays are excluded. ANAF cites Reg. 1182/71 for the counting method. Romanian public holidays include movable Orthodox Easter and Pentecost dates.

**How to avoid:**
- Implement the deadline as a pure, unit-tested function `deadline(issue_date, holiday_calendar)`, with a maintained holiday table (seed with the official yearly list, including Orthodox Easter). Make the day count a config constant, because this rule has already flipped once.
- Send as soon as the invoice is issued by default. The deadline is a safety net, not a plan.
- Surface a countdown on the invoice list and push notifications for invoices not yet validated (not merely not sent) at T-2 working days.
- Do not use the upload timestamp as the "sent" date. The relevant event is the invoice being transmitted within the deadline. Track both.
- The deadline is measured from the invoice date, so backdating an invoice at issue time is never a way to be compliant and must be prevented or loudly warned about.

**Warning signs:**
`issue_date + 5 days` anywhere in code. No holiday table. Tests only cover Monday-to-Friday cases.

**Phase to address:** P3. Holiday table scaffolding can land in P1.

`[VERIFY]` Confirm the current text (OUG 89/2025 as in force, and any later amendment) before coding. Sources disagree on fine granularity (per invoice vs per violation).

---

### Pitfall 5: ANAF OAuth and token lifecycle handled like a normal OAuth integration

**What goes wrong:**
The integration works for weeks, then silently stops. Or it never works on mobile. Typical failures:
- Refresh token not persisted after rotation, so the next refresh fails.
- Trying to run the authorization step on the phone. It needs a qualified digital certificate (USB/PKCS#11 token), which a phone browser generally cannot present.
- Client secret embedded in the mobile app.
- No monitoring, so the user finds out at day 6 of a deadline.

**Facts `[MED]` (anafpy third-party reference and an academic paper agree; ANAF's own page confirms only the certificate requirement and the IdP host):**
- Authorize and token endpoints are on `logincert.anaf.ro/anaf-oauth2/v1/`. The same host serves test and production.
- Access token is a JWT valid 90 days. Refresh token is a JWT valid 365 days. Refresh rotates: both new tokens must be saved.
- The qualified certificate is needed only for the interactive authorize step. Token exchange and refresh use HTTP Basic client authentication and no certificate.
- After the authorization code is issued, exchange it quickly (about 60 s reported). The redirect URI must be `https` and match the registered value exactly.
- A Sovos status notice reports ANAF's automatic renewal has been unreliable, so integrations should not rely on it alone.
- Revoking headlessly is not available. "Renunțare OAuth" in the portal deletes all app profiles and client ID/secret pairs, forcing re-registration.
- You must register your application in the ANAF developer portal first. This takes calendar time and needs the SPV account with the right role.

**How to avoid:**
- Tokens and client secret live server-side only, encrypted at rest (envelope encryption with a key outside the DB). The mobile app never sees ANAF tokens.
- Do the one-time authorization on a desktop browser with the certificate. Build a minimal web "Connect ANAF" page on the backend (the project already plans a web client). Document this as an onboarding step. The user's certificate must be valid and registered in SPV.
- Refresh proactively (for example at 30 days before expiry, and on any 401), in a single-flight job guarded by a lock so two workers cannot refresh concurrently and invalidate each other's rotated token. Write the new pair in one transaction before using the new access token.
- Track `refresh_expires_at`. Alert at T-60, T-30, T-7 days with a "re-authorize" call to action. The 365-day wall is a recurring chore, so it needs a reminder feature.
- Treat 401/403 distinctly from 429 and 5xx. Do not mark the connection broken on a transient 5xx.
- Log token events (refreshed, failed, expired) without logging token values.

**Warning signs:**
Tokens stored in env vars or a config file. No `refresh_expires_at` column. A mobile screen titled "Log in with ANAF".

**Phase to address:** P3 (spike the real authorization flow early; this is the highest-uncertainty item in the whole project).

---

### Pitfall 6: Generating UBL XML that passes XSD but fails CIUS-RO Schematron, especially for a non-VAT payer

**What goes wrong:**
Invoices are rejected at upload for rules that a generic UBL library never checks. The seller being a non-VAT-registered PFA is the common path for this project and the one least covered by tutorials.

**Specifics `[MED]` unless noted:**
- Non-VAT seller: VAT category is `O` (not subject to VAT). Rules BR-O-11/12 forbid mixing `O` with other VAT breakdowns and forbid a VAT rate on `O` lines. When the PFA later becomes a VAT payer, lines move to `S` with a rate, and the seller VAT identifier becomes mandatory. This switch is a data-model concern, not a template tweak.
- Bucharest addresses: when country is RO and subdivision is RO-B, the city (BT-52 buyer, same rule family for seller) must use the SECTOR-RO list `SECTOR1`..`SECTOR6`. All other counties need valid ISO 3166-2:RO subdivision codes (`RO-CJ`, `RO-IF`, ...). Free-text addresses from clients are the usual cause of rejection.
- Customer identifier: company buyers need the CUI (with or without the RO prefix according to VAT status). Individuals without a tax ID use the 13-zero placeholder, as set by Law 88/2026 `[MED]`. Foreign buyers have different rules (see Pitfall 11).
- Sums: BR-CO-10/13/15/17 tie line totals, VAT breakdown and document totals together. See Pitfall 7.
- The Schematron rule set is revised periodically (EN 16931 artefacts roughly twice a year, plus CIUS-RO updates). Pin the version used.

**How to avoid:**
- Normalize addresses at entry. A county dropdown that maps to ISO 3166-2:RO codes, and a sector dropdown that is only shown for Bucharest.
- Run local validation before upload: XSD, then the EN 16931 and CIUS-RO Schematron, in CI against a fixture corpus (non-VAT services, VAT services, credit note, storno, foreign client, individual client, zero-VAT lines, discounts, multiple VAT rates).
- Also use ANAF's own validate service before first upload in production. `[VERIFY]` the exact endpoint and quota from the current ANAF technical guide, since the static pages fetched here did not list it.
- Build the XML from the same normalized snapshot as the PDF (Pitfall 2) through a typed model, never string concatenation. Escape and sanitize text fields.
- Treat the ANAF error response as data: parse the rule IDs (`BR-RO-*`, `BR-*`, `BT-*`) and map the common ones to user-readable messages in Romanian.

**Warning signs:**
First production upload is the first Schematron run. No fixture for the non-VAT `O` path. Addresses stored as one free-text line.

**Phase to address:** P3, with address and client schema decisions in P1.

---

### Pitfall 7: Floating-point money and wrong VAT/rounding order

**What goes wrong:**
Totals differ by 0.01 between the PDF, the XML, and the user's expectations. Peppol/EN 16931 rules BR-CO-15 or BR-CO-17 fire and the invoice is rejected. When VAT is on, per-line VAT is rounded and summed, which differs from the per-rate-group VAT the standard expects.

**Why it happens:**
JS/Dart doubles, or rounding at the wrong step. EN 16931 computes: line net amounts, then sum per VAT category, then VAT per category (taxable amount x rate / 100, rounded to 2 decimals), then totals. `[MED]` (the BR-CO-17 formula was confirmed only from secondary sources `[VERIFY]` against the CEN/Peppol rule text).

**How to avoid:**
- Money as integer minor units (bani) or a decimal type. No binary floats anywhere, including the mobile client's display logic.
- One shared calculation module (a single implementation on the server). Clients display what the server computed. Unit prices may carry more than 2 decimals (hours x hourly rate), so define when line amounts round (at line, 2 decimals).
- Property-based tests: for random lines, totals from the calculator equal the Schematron-expected totals.
- Also decide gross-vs-net entry: if the user types gross prices after becoming a VAT payer, backing out net and VAT creates rounding drift. Prefer net entry and compute gross.

**Warning signs:**
`double` or `number` for amounts. Totals computed independently in the PDF template and the XML builder. No test with a 3-line, 2-rate invoice.

**Phase to address:** P1 (engine), P3 (Schematron-backed tests).

---

### Pitfall 8: Hardcoded VAT rates and no plan for the non-VAT to VAT-payer transition

**What goes wrong:**
Rates are constants in code, and the Aug 2025 change shows how fast they move. Or the app has a boolean `is_vat_payer` that flips everything retroactively. Or the user crosses the threshold, the app does nothing, and the user owes VAT they never charged.

**Facts `[MED]`:**
- Since 1 Aug 2025 the standard VAT rate is 21% (was 19%) and the reduced rate is a single 11% (the old 9% and 5% were merged). Which supplies get 11% was initially unclear. Rate depends on the chargeability date, not the invoice date, so advances and invoices straddling the change need care.
- The small-business exemption threshold is 395,000 lei since 1 Sep 2025 (was 300,000). Exceeding it obliges VAT registration. Sources conflict on the exact filing deadline (the day it is crossed vs 10 days); the normal regime applies from the transaction that crosses the threshold, applied to the whole transaction, and the VAT difference is regularized afterward `[MED, VERIFY]`.
- The threshold calculation (which revenues count) is itself non-trivial.

**How to avoid:**
- A `vat_rates` table with `valid_from/valid_to`, category, and the legal-reason text for exempt/`O` categories. Rate lookup by chargeability date.
- Company-level `vat_status_periods` (non-payer from..to, payer from..), never a bare boolean. Invoice snapshot records the status in force.
- Ship a turnover tracker from the start (it is cheap with invoice data): running total of qualifying revenue vs 395,000 lei, with alerts at 80% and 95% and a "you will cross the threshold with this invoice" warning at issue. This protects the user from a real fiscal cost and is a differentiator.
- Plan the "became VAT payer" workflow explicitly (new series? updated seller VAT ID, switch category `O` to `S`, regularization invoices). Do not leave it as a settings toggle.

**Warning signs:**
`const VAT = 0.19` (or 0.21) anywhere. Boolean `isVatPayer`. No test that issues the same invoice on two dates around a rate change.

**Phase to address:** P1 (model) and P3 (XML categories). Turnover tracker can slot into reports later, but the data model must support it from P1.

---

### Pitfall 9: Storno, credit note and corrective-invoice semantics mixed up

**What goes wrong:**
The app stornoes an invoice by flipping its status, or generates a "negative invoice" with a fresh number but no reference, or sends the wrong document type code to e-Factura. ANAF or the client's accountant cannot match it to the original. A storno gets issued because "the client didn't pay" (not allowed `[MED]`). A rejected invoice gets stornoed unnecessarily (Pitfall 3).

**Facts `[MED]`:**
- Type 380 with negative quantities/amounts is a storno of an invoice. Unit price (BT-146) stays positive. It must reference the original via BT-25 (preceding invoice number) and BT-26 (its issue date).
- Type 381 (credit note) uses positive values and may carry the same references.
- Type 384 is a corrective invoice under art. 330(1)(b), with mandatory reference to the original. Scenarios exist where the original values are negated and corrected values added. Correcting buyer identifiers (BT-47/BT-48) cannot use the negative-value scenarios.
- A storno is itself an invoice: gets its own number from the series and must itself be transmitted within the deadline.
- A storno can be partial. Corrected-by-storno-plus-new-invoice is a common pattern.

**How to avoid:**
- Pick one convention for v1 and document it (recommended: full or partial storno as 380 with negative values plus BT-25/BT-26, matching ANAF's own code guide). Confirm with the user's accountant. Keep 381/384 as explicit later options. The data model should have `document_type` and `corrects_document_id` from day one.
- Storno UI: "Stornează" creates a draft with negated lines referencing the original, and it goes through the normal issue and transmit path.
- Block storno on a document that was never validated by ANAF (the fix is resend). Block storno of a storno.
- Link both directions in the UI and in PDF text ("Storno la factura SERIA nr. X din data Y").
- The PDF must show negative amounts for negative-380 storno.

**Warning signs:**
`invoice.status = 'stornoed'` with no referencing document. No `corrects_document_id`. Storno path skips numbering or e-Factura.

**Phase to address:** P2 (document semantics) and P3 (type code mapping).

`[VERIFY]` Which convention the accountant prefers for a services-only PFA, and how D394 reports the storno.

---

### Pitfall 10: Relying on ANAF as the archive, and losing legally required data

**What goes wrong:**
The app stores only its own DB rows. ANAF messages (XML and error messages) are downloadable for a limited window (reported 60 days `[MED]`, and the `listaMesajeFactura` call accepts `zile` between 1 and 60 `[MED]`). After that, retrieval is on request only. Received supplier invoices not downloaded in time are effectively gone from the app. Meanwhile art. 319(31) still obliges the taxpayer to keep issued and received invoice copies `[MED]`.

**Retention period:** Sources conflict. Older material says 10 years. Post-Law 36/2023 material says 5 years for supporting documents, 10 for registers and statements `[MED, VERIFY]`. Default to the longer (10 years) at near-zero cost.

**How to avoid:**
- Store forever: the exact XML sent, the ANAF response zip (contains the signed validation response, i.e. the legally meaningful proof of registration), the PDF, and for received invoices the original zip plus parsed fields.
- Poll `listaMesajeFactura` on a schedule (at least daily, and always well inside the lookback window) and on app open. Track a high-water mark and dedupe by message ID, but also store a repeat-safe download state so a failed download retries.
- Never implement hard delete for fiscal documents. GDPR erasure does not override a legal retention obligation (Art. 17(3)(b)); document that in the privacy notes. Allow pseudonymising only non-required fields after the retention period expires.
- Backups: tested restore, encrypted, in a different failure domain. Hosting location must allow producing documents to authorities without delay and must not be in a country without a suitable mutual-assistance instrument (art. 319(32)) `[MED]`. Pick an EU region.
- Export-all button (ZIP of XML+PDF per month) so the user can hand the accountant everything and is not locked in.

**Warning signs:**
Received invoices fetched "on demand" only. No stored ANAF response zip. Backups never restored in a test.

**Phase to address:** P3 (download and archive), P1 (no-delete policy).

---

### Pitfall 11: Customer model too simple (company only), and foreign/individual buyers breaking e-Factura

**What goes wrong:**
Every client is assumed to be a Romanian company with CUI. Real cases: individual (with or without CNP), foreign EU company, foreign non-EU company, public institution, a PFA client with CNP only. Invoices to them either fail validation or get wrongly sent to e-Factura.

**Facts:**
- B2B to Romanian-established businesses must go through RO e-Factura since 1 Jan 2024. B2C reporting was extended to 2025 with a CNP and then reworked by Law 88/2026: B2C = buyer without a tax ID or with CNP only. Such invoices use the 13-zero placeholder, are generally exempt from RO e-Factura transmission unless the buyer is in the optional register, and CNP collection is optional `[MED]`. The PFA's B2C obligation timeline had several changes and conflicting reports (one headline said individuals have no obligation until 1 Jun 2026) `[LOW, VERIFY]`. Do not hardcode.
- Foreign buyers outside Romania: generally outside RO e-Factura (non-residents may opt in by a form) `[MED]`. The app must not require CUI and must not submit them by default. VAT treatment for a non-VAT PFA selling services abroad is its own topic `[LOW, VERIFY]`.
- The ANAF public company lookup (no auth, returns name, address, VAT status and e-Factura registration) can prefill and validate clients `[LOW]`. Verify the current endpoint and terms. It is the same data ANAF validates against, so reuse reduces rejections.

**How to avoid:**
- `client_type` enum: `ro_company`, `ro_individual`, `eu_company`, `non_eu`, and a per-client `einvoice_mode` (`required`, `exempt_b2c`, `optional`). Drive "send to ANAF" off this, with a manual override.
- Validate CUI checksum locally, then optionally via the ANAF lookup. Store the lookup snapshot date.
- Minimise personal data: do not store CNP unless the client volunteers it. If stored, encrypt and restrict.

**Warning signs:**
`client.cui NOT NULL`. A single address string. CNP stored in plaintext "just in case".

**Phase to address:** P1 (client model), P3 (routing rules).

---

### Pitfall 12: Auto-send enabled before the pipeline is proven (no undo exists)

**What goes wrong:**
Auto-send submits a malformed or wrong-customer invoice to production ANAF. A validated invoice cannot be deleted or edited `[MED]`, and there is no "cancel upload" button. The only recovery is storno plus a new invoice, which adds numbers, noise in D394, and possibly accountant fees.

**How to avoid:**
- Ship manual send first, with a clear confirmation screen showing the exact buyer, totals and e-Factura type. Auto-send is a later per-company toggle, off by default, gated on a pass of local validation and a short delay window (for example 10 minutes after issue, cancellable) before the upload.
- Use the ANAF test environment for all development. Note that the OAuth host is shared between test and prod and only the API path differs (`/test/` vs `/prod/`), so guard environment selection in config and show an unmistakable "TEST" banner. Never let a test upload use production tokens by accident, and vice versa.
- First production send is a deliberate, low-value, real invoice.

**Phase to address:** P3 (manual), a later sub-phase for auto-send.

---

### Pitfall 13: Treating the PDF as the legal invoice and generating PDF from a different source than XML

**What goes wrong:**
For B2B, the structured XML in RO e-Factura is the legal document, while the PDF is informational. If the PDF is built from a separate template path with separate maths, it disagrees with the XML. Also, content required on the PDF is missed (both parties' identity, series/number/date, descriptions, VAT breakdown or the reason for no VAT, currency/rate when foreign, payment terms).

**How to avoid:**
- Single issued snapshot (Pitfall 2) feeds both. Consider ANAF's XML-to-PDF transformation service for a reference rendering, `[VERIFY]` its availability and quotas.
- Mandatory-content checklist per document type encoded as tests (invoice, proforma, receipt, storno), reviewed by the accountant once.
- Proforma: not a fiscal document, never in e-Factura, does not consume the invoice series, clearly labelled "Factură proformă - nu este document fiscal", and converting to an invoice creates a new document that references it.
- Fonts: Romanian diacritics need the comma-below forms (ș U+0219, ț U+021B). Many fonts and legacy data use cedilla forms (ş U+015F, ţ U+0163) or miss the glyphs, producing tofu boxes. Embed a font with full Romanian coverage and normalise cedilla to comma-below on input.
- Email: attach the PDF generated from the stored snapshot. For B2B, emailing a PDF is a courtesy, not delivery. Delivery is through e-Factura. Make the UI wording say so, since sending B2B only by email is the 15% fine scenario.

**Warning signs:**
Separate formatting code for amounts in PDF and XML. Template tests only with ASCII names. A user can email an invoice that is not yet transmitted.

**Phase to address:** P2, with P3 tying XML and PDF together.

---

### Pitfall 14: SmartBill cutover creating duplicate or discontinuous series, or double-handling e-Factura

**What goes wrong:**
The user switches mid-year. The new app starts at 1 and collides with existing SmartBill numbers, or both systems issue in the same series during overlap. Or inbound invoices are processed in two systems and the accountant sees different sets.

**How to avoid:**
- Cutover plan as a P1/P3 deliverable: choose a cutover date, either continue the existing series from the last SmartBill number (set the counter explicitly) or open a brand-new series (new numbering decision), and make SmartBill read-only from that day.
- Import historical invoices (at least number, date, client, total, e-Factura status) so reports and the VAT turnover tracker (Pitfall 8) start with the right year-to-date figure and so duplicates are detectable.
- ANAF OAuth tokens are per application. Authorizing this app does not need removing SmartBill's authorization, but messages should be treated as read-only listing for the shared window. Confirm before cancelling the SmartBill subscription that all invoices of the period are validated and archived locally (Pitfall 10).

**Warning signs:**
First invoice number is 1 in a company that has issued invoices this year. No import. No cutover checklist.

**Phase to address:** P1 (counter seeding), P3 (go-live checklist).

---

## Moderate Pitfalls

### Pitfall 15: Fiscal dates stored as UTC timestamps

**What goes wrong:** An invoice issued at 00:30 Bucharest time on the 1st is stored as 21:30 UTC on the 30th and dates to the wrong month, or a deadline is computed on the wrong day. Mobile device clocks and time zones differ from the server.
**Prevention:** Fiscal dates (`issue_date`, `due_date`, `delivery_date`) are `DATE` values in `Europe/Bucharest`. The server decides "today", never the device. Timestamps are only for audit.
**Phase:** P1.

### Pitfall 16: Invoice date and delivery/chargeability date not separated

**What goes wrong:** The service period is mixed with the issue date. For services, chargeability and the deadline for issuing the invoice (reportedly by the 15th of the month after the supply `[LOW, VERIFY]`) matter once VAT applies, and the BNR rate and VAT rate depend on chargeability.
**Prevention:** Model `issue_date`, `supply_date` (or period), and `due_date` separately from day one. Reject backdated `issue_date` earlier than the last issued invoice date in the same series unless explicitly confirmed (sequential numbers should follow sequential dates).
**Phase:** P1.

### Pitfall 17: BNR exchange rate mishandled (later phase)

**What goes wrong:** Rates fetched on demand from a flaky endpoint, the wrong day used, or the rate changing on a re-rendered PDF.
**Facts `[MED]`:** BNR publishes a daily rate on banking days (around midday). Sources conflict on which day's rate applies for VAT purposes: the methodological norms point to the latest BNR rate at the chargeability date (the rate published the previous banking day), with alternatives (ECB or bank rate) allowed under art. 290 in some cases. A forum claim of "rate on invoice date" is not authoritative. For invoices not in RON, the VAT amount must also be stated in RON (BT-111 in the e-Factura model `[LOW, VERIFY]`). Income tax conversion for a PFA uses different rate rules (annual average vs transaction date) `[LOW, VERIFY]`, so do not reuse the VAT rate logic for income reports.
**Prevention:** Daily ingestion job that stores every rate with its publication date, a weekend/holiday fallback to the last published rate, the rate and date frozen in the invoice snapshot, and a configurable policy per use (VAT, accounting, income tax). Agree with the accountant before implementing.
**Phase:** P5+ (multi-currency), but keep `currency` and `exchange_rate` columns in the P1 snapshot so v1 data is migration-safe.

### Pitfall 18: Chitanță treated as universally valid; cash handling rules ignored

**What goes wrong:** The app lets the user issue a chitanță for cash collected from an individual. Sources say cash/card collections for services to individuals normally require an electronic fiscal cash register and a bon fiscal, not a chitanță `[MED]`. A chitanță is used for cash from businesses, and a PFA that only gets bank transfers is generally not obliged to have a cash register `[MED]`. Also, cash payment ceilings exist (for example daily limits on cash payments between businesses) `[LOW, VERIFY]`.
**Prevention:** Receipt document type allowed only against an invoice, with payment method recorded. Show a warning when the buyer is an individual and the method is cash. Receipt series separate from invoice series, with its own gap-free counter. Do not send receipts to e-Factura.
**Phase:** P2. Verify cash register obligation for the user's CAEN activity with the accountant.

### Pitfall 19: Polling and rate limits

**What goes wrong:** Naive polling (every minute per invoice) hits 429. One third-party client documents 1,000 requests/minute and returns 429 when exceeded `[LOW]`. Reports from practitioners say sending throughput is far lower in practice and the status endpoint can lag. ANAF's terms allow temporary or permanent access restriction.
**Prevention:** Exponential backoff with jitter on `stareMesaj` (first check after ~30 s, then widening), a single scheduled `listaMesajeFactura` poll per company, and a global concurrency limit of 1 to 2 in-flight calls. Treat HTTP 429/5xx as retryable, 4xx as fatal. `[VERIFY]` the current per-endpoint daily quotas in the ANAF technical guide, because they were not retrievable here.
**Phase:** P3.

### Pitfall 20: Parsing received invoices as if they all look like yours

**What goes wrong:** Supplier invoices vary: credit notes, storno with negative values, different VAT categories, embedded attachments (base64), multiple lines, non-RON currency, and occasionally invoices not matching the generator's assumptions. The parser crashes and the whole poll loop stops.
**Prevention:** Store the raw zip first, parse second, and make parsing failures non-fatal per document (flag "needs review"). Handle both `Invoice` and `CreditNote` roots. Match received documents by ANAF message ID and supplier CUI.
**Phase:** P3.

### Pitfall 21: Mobile client numbering, offline and retries

**What goes wrong:** Offline "issue" on the phone invents numbers locally and conflicts later. Retried requests create duplicates. Tokens (app auth) stored insecurely.
**Prevention:** Drafts can be created offline. Issuing requires a server round trip and always carries an idempotency key. App auth tokens in the OS keystore and short-lived. The client never computes fiscal totals independently.
**Phase:** P4.

### Pitfall 22: Email deliverability and legal evidence

**What goes wrong:** Invoice emails land in spam (no SPF/DKIM/DMARC from the sending domain), or bounce silently. There is no record of what was sent to whom.
**Prevention:** Use a transactional provider with a verified domain (SPF, DKIM), store a send log (recipient, attachment hash, provider message ID, status), and show delivery status on the invoice. Remember e-Factura is the official B2B channel.
**Phase:** P2.

### Pitfall 23: Legal holiday and rule data hardcoded

**What goes wrong:** Holiday list, VAT rates, threshold, deadlines and ANAF rule versions are scattered in code, and the rules have changed several times in 2025 and 2026 alone (rates Aug 2025, threshold Sep 2025, deadline Jan 2026, B2C Law 88/2026 May 2026).
**Prevention:** One "fiscal rules" module/config with effective dates, covered by tests. Add a review checkpoint at each January and each ANAF circular. This is the maintenance cost of the project and should be explicit in the roadmap.
**Phase:** P1 onward.

---

## Minor Pitfalls

### Pitfall 24: Seller/company identity details

**What goes wrong:** PFA registered name, CIF, trade-register number format and "sediu" address differ from what is printed or sent. Free-text company name copied from SmartBill.
**Prevention:** Pre-fill the company profile from the ANAF lookup and have the user confirm. Keep the data in a versioned company profile that is snapshotted per invoice.
**Phase:** P1.

### Pitfall 25: Phishing and fake ANAF messages

**What goes wrong:** ANAF warned of fake messages "from ANAF" asking for invoice information `[MED]`. If the app ever shows free-text ANAF messages or links, users may trust them.
**Prevention:** Show only messages retrieved via the authenticated API, rendered as plain text without links.
**Phase:** P3.

### Pitfall 26: Premature multi-tenancy or premature feature breadth

**What goes wrong:** The SaaS question is undecided, and designing subscriptions, multi-user, SAF-T D406 and OCR up front delays the one thing that matters: replacing SmartBill for invoicing plus e-Factura.
**Prevention:** Single company, but include `company_id` on every table and keep tokens per company, which is cheap and keeps the door open. Do not build billing, roles or tenant isolation until the decision is made. Sequence later features after v1 has run in production for at least a full month-end with the accountant.
**Phase:** Roadmap-level.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| DB sequence for invoice numbers | Zero code | Gaps and duplicates, audit red flag | Never |
| Join-at-render PDF (no snapshot) | Simple CRUD | Old invoices change, XML/PDF mismatch | Never |
| Float or JS number for money | Fast to write | Rounding rejections, silent 1-ban drift | Never |
| Single `sent` status | Small schema | Cannot model rejected/awaiting/validated, duplicate sends | Never |
| Hardcoded VAT 21% | Works today | Next rate change breaks history | Only inside a dated rates table |
| Skip local Schematron validation, rely on ANAF errors | Less setup | Every bad invoice is a live production incident, uncertain deadline impact | Only for the first spike against the test environment |
| Tokens in env/config | Fast integration | Leak risk, no rotation handling | Local dev only |
| Skip holiday calendar (weekends only) | Simple | Wrong deadlines around Easter/Dec holidays | Never past the spike |
| Manual SmartBill history import skipped | Faster cutover | No year-to-date turnover, duplicate risk | Acceptable only if the cutover is on 1 January |
| Single company assumed with no `company_id` | Less code | Painful migration if it becomes a product | Not recommended, `company_id` is nearly free |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| ANAF OAuth | Not saving the rotated refresh token, parallel refreshes | Single-flight refresh job, transactional write of both tokens, expiry alerts at 60/30/7 days before the 365-day wall |
| ANAF OAuth | Doing the authorize step on a phone | Authorize on desktop with the qualified certificate through a backend web page |
| ANAF upload | Retrying blindly after a timeout | Persist upload index, query `stareMesaj`, retry only when no index or rejected |
| ANAF upload | Treating HTTP success as invoice accepted | Success only means received for processing. Wait for the validated/rejected result |
| ANAF messages | Fetching received invoices lazily | Scheduled poll well within the 1-60 day window, store raw zip and the signed response |
| ANAF environments | Mixing test and prod tokens/URLs | Environment is explicit config, banner in UI, separate token rows |
| UBL/CIUS-RO | Only XSD validation | XSD plus EN 16931 and CIUS-RO Schematron pinned to a version, in CI |
| ANAF company lookup | Assuming it is always up or stable | Cache with timestamp, degrade to manual entry |
| BNR rates | Fetching at invoice time | Daily ingest job with stored publication dates and holiday fallback |
| Email provider | Sending from a bare domain | SPF/DKIM/DMARC, send log with attachment hash |

## Performance Traps

Scale is one PFA, so performance is not a risk. The traps are about correctness under concurrency and ANAF limits.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Parallel issue requests on one series | Duplicate or skipped numbers | Row lock on series counter, idempotency key | First double-tap, long before any scale |
| Aggressive status polling | HTTP 429, access restriction risk | Backoff, global concurrency of 1-2 | Bulk sends, e.g. recurring invoices at month start (P5+) |
| Bulk recurring invoices all issued and sent at once | ANAF throttling, deadline pressure on failures | Queue with rate limit, retry with state | When recurring invoicing ships |
| PDF generation on request for every list view | Slow mobile lists | Serve the stored PDF bytes | Hundreds of invoices |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| ANAF tokens/client secret in the mobile app or client-side | Anyone can submit invoices in the user's name | Server-side only, encrypted at rest, never logged |
| Qualified-certificate private key or PIN uploaded to the server | Catastrophic: lets anyone sign as the user | Never ask for it. The cert stays on the user's token, used only in the browser authorize step |
| Unauthenticated PDF/XML download links | Customer and fiscal data leak (CUI, address, amounts, possibly CNP) | Signed, expiring links, authenticated endpoints |
| CNP and IBAN stored in plaintext or logged | GDPR exposure | Minimise, encrypt sensitive columns, scrub logs |
| Missing audit log for issue/send/storno | Cannot prove what happened to an invoice | Append-only audit table for fiscal state changes |
| Full-text logging of request bodies | Leaks tokens and personal data | Allow-list logging fields |
| Hosting outside the EU or a country without mutual assistance | Art. 319(32) location constraint `[MED]` | Choose an EU region and record it in the privacy notes |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Showing ANAF errors as raw Schematron text | User cannot fix the invoice | Map common rule IDs to Romanian explanations, point to the field |
| "Sent" badge without distinguishing validated | User thinks the deadline is met when it is not | Distinct badges: Emisă, Trimisă, Validată ANAF, Respinsă, with the deadline date |
| Issuing is a single tap with no preview | Wrong client or amount becomes a permanent fiscal document | Preview and explicit confirm that says the number will be consumed |
| Allowing edit of an issued invoice "just this once" | Breaks immutability | Offer storno/correction flow with guidance |
| No reminder for the yearly ANAF re-authorization | Silent outage after 365 days | Reminder with deep link to reconnect |
| Hiding VAT-threshold progress | User crosses 395,000 lei unaware | Progress indicator and warnings |

## "Looks Done But Isn't" Checklist

- [ ] **Invoice numbering:** Often missing concurrency safety. Verify two simultaneous issue calls on one series produce consecutive, unique numbers, and a failed issue does not burn a number.
- [ ] **Issue:** Often missing snapshot immutability. Verify changing the client name afterwards leaves the old PDF byte-identical.
- [ ] **e-Factura send:** Often missing the result handling. Verify an intentionally invalid invoice ends as "Respinsă" with readable reasons and can be fixed and resent under the same number.
- [ ] **e-Factura send:** Often missing idempotency. Verify killing the worker after upload and before saving the result does not produce a second upload.
- [ ] **Deadline:** Often missing holidays. Verify an invoice issued the Thursday before a long weekend, and one issued around Orthodox Easter, give the right date.
- [ ] **OAuth:** Often missing rotation. Verify after a refresh both tokens are stored, and after 2+ refresh cycles the integration still works. Verify the reconnect flow when the refresh token is expired.
- [ ] **Non-VAT path:** Often missing category `O` fixtures. Verify a non-VAT services invoice passes local and ANAF test validation, and that the VAT-payer fixture (21%) also passes.
- [ ] **Bucharest client:** Often missing SECTOR handling. Verify an RO-B address with `SECTOR3` passes.
- [ ] **Storno:** Often missing the reference. Verify BT-25/BT-26 are populated, negative values are consistent in PDF and XML, and the storno itself is sent to ANAF.
- [ ] **Received invoices:** Often missing archive. Verify the raw zip is stored, a bad XML does not stop the loop, and the same message is not imported twice.
- [ ] **Archive:** Often missing proof. Verify the signed ANAF response is stored next to the XML, and backup restore was actually tested.
- [ ] **PDF:** Often missing diacritics. Verify "Șt. Țăranu, București" renders with correct glyphs, and cedilla input is normalised.
- [ ] **Proforma/receipt:** Often missing separation. Verify a proforma never consumes an invoice number and never reaches e-Factura.
- [ ] **Money:** Often missing property tests. Verify PDF totals equal XML totals for a multi-rate, multi-line, fractional-quantity invoice.
- [ ] **Cutover:** Often missing counter seeding. Verify the first invoice number continues from SmartBill (or a new series is declared in the numbering decision).

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Gap or duplicate number discovered | HIGH | Do not renumber. Document the gap/duplicate in an internal note, issue a correction under art. 330 referencing the original with an explanation, and consult the accountant on D394 and the numbering decision |
| Invoice rejected by ANAF and deadline not yet passed | LOW | Fix and resend with the same number and series |
| Invoice rejected and deadline passed | MEDIUM | Resend immediately (a late transmission is better than none), keep evidence of the rejection timestamps, and expect a possible fine |
| Wrong invoice validated by ANAF | MEDIUM | Storno (or credit/corrective as agreed with the accountant) plus a new correct invoice, both transmitted in time |
| Duplicate accepted at ANAF (non-identical XML) | MEDIUM | Storno the duplicate, referencing the first one. Add the check that prevents it |
| Refresh token expired or lost | LOW-MEDIUM | Desktop re-authorization with the certificate, and if the app profile was deleted, re-register the application in the ANAF portal |
| ANAF messages beyond the lookback window not downloaded | MEDIUM | Request copies via the SPV on-request archive path, then import manually |
| VAT threshold crossed unnoticed | HIGH | Register immediately, apply VAT from the crossing transaction, issue corrective invoices as the accountant advises, and regularize in the first D300 `[MED, VERIFY]` |
| Wrong rate applied around a VAT change | MEDIUM | Corrective invoices under art. 330 and regularization with the accountant |
| Data loss with no restorable backup | HIGH | Re-download what ANAF still holds (within window), request copies for older documents, and rebuild PDFs from XML |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1. Numbering gaps/duplicates | P1 (re-test P4) | Concurrency test: N parallel issues give N consecutive numbers. Rollback test leaves no gap |
| 2. Mutable issued invoices | P1 | DB rejects UPDATE on issued rows. Old PDF byte-identical after client edit |
| 3. Issued vs transmitted state, rejection flow | P1 schema, P3 behaviour | Fault-injection test: crash mid-upload, no duplicate. Rejected invoice resent under same number |
| 4. Deadline logic | P3 | Unit tests across weekends, holidays, Easter. Alert at T-2 |
| 5. OAuth lifecycle | P3 (spike first) | Two consecutive refreshes in test. Expiry alert fires. Mobile never holds ANAF tokens |
| 6. CIUS-RO / Schematron / non-VAT | P3 (model in P1) | Fixture corpus passes local Schematron and ANAF test environment |
| 7. Money and rounding | P1 | Property tests vs Schematron totals. No float types |
| 8. VAT rates and transition | P1 (model), P3 (XML) | Rates table with dates. Turnover tracker present. Rate-change date test |
| 9. Storno semantics | P2 + P3 | Storno references original, own number, transmitted, PDF shows negatives |
| 10. Archive and retention | P3 | Raw zips stored. Restore test. No delete path |
| 11. Client types and B2C/foreign | P1 + P3 | Fixtures for company, individual (13 zeros), foreign. Routing rule per type |
| 12. Auto-send safety | P3 | Auto-send off by default, delay window, TEST banner |
| 13. PDF/XML consistency, proforma, diacritics | P2 + P3 | Totals equality test. Diacritics golden PDF |
| 14. SmartBill cutover | P1 + P3 | Counter seeded. Go-live checklist signed |
| 15. Fiscal dates timezone | P1 | Test at 00:30 Bucharest on month boundary |
| 16. Issue vs supply date | P1 | Separate fields. Backdating guard |
| 17. BNR rates | P5+ (columns in P1) | Daily ingest with weekend fallback. Rate frozen in snapshot |
| 18. Chitanță validity | P2 | Warning on cash from individual. Not sent to e-Factura |
| 19. Polling and rate limits | P3 | Backoff and concurrency limit under load test |
| 20. Received-invoice parsing | P3 | Malformed and credit-note fixtures do not stop the loop |
| 21. Mobile offline and idempotency | P4 | Retry and offline tests never duplicate |
| 22. Email deliverability | P2 | SPF/DKIM pass, send log recorded |
| 23. Fiscal rules in config | P1 onward | Single dated rules module, yearly review task |
| 24-26. Minor | P1 / P3 / roadmap | Per item |

**Phases most likely to need dedicated deeper research (flag for roadmap):**
- P3 (e-Factura): highest. Needs a hands-on spike on the real ANAF OAuth registration, the test environment, the validate endpoint and its quotas, current CIUS-RO version and Schematron, and the exact B2C/PFA obligations after Law 88/2026.
- P2 (documents): moderate. Needs one accountant review of mandatory PDF content, storno convention and cash/receipt rules.
- P5+ (BNR/multi-currency): needs a fiscal decision on which rate applies for VAT vs income tax. Do not start before it is confirmed.
- P1 (core): standard patterns, but the numbering decision text (internal "decizie de numerotare") should be drafted with the accountant.

## Open Verification Items (need accountant or ANAF primary text)

1. Current text of the e-Factura deadline and fine granularity (OUG 89/2025 as in force, per-invoice or per-violation).
2. PFA obligations for B2C after Law 88/2026 (entry into force date, optional register mechanics).
3. ANAF API quotas per endpoint, and the validate/transform endpoints' availability and limits (static pages fetched here did not list them).
4. Exact numbering rule wording (no-gap requirement), and the chosen storno convention (380 negative vs 381).
5. Retention period for invoices of a PFA (5 vs 10 years) and treatment of electronic archives.
6. VAT registration deadline on crossing 395,000 lei, and which revenues count toward the threshold.
7. BNR rate rule for VAT (chargeability date vs previous banking day) and for PFA income tax conversion.
8. Cash register obligation for the user's CAEN code, and chitanță usage limits.
9. Whether non-VAT PFA seller identifier must be sent without the RO prefix in CIUS-RO.

## Sources

- ANAF OAuth overview page (HIGH for the certificate requirement and the IdP/API hosts; the page itself omits token lifetimes): https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_oauth.html
- ANAF e-Factura endpoint URLs (HIGH for endpoint paths, no limits stated): https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/url_eFactura.html
- anafpy OAuth reference (MED, third party that cites ANAF's PDF; token lifetimes, rotation, 429, 60 s code window): https://anafpy.readthedocs.io/en/latest/anaf-reference/oauth/authentication/
- anafpy e-Factura API reference (MED, endpoint parameters, `zile` 1-60): https://anafpy.readthedocs.io/en/latest/anaf-reference/efactura/api/
- Sovos tax authority status notice on ANAF token auto-refresh (MED): https://tax-authority.status.sovos.com/issues/66e9ff21f02f464b3d82f3fd
- Startupcafe, OUG 89/2025 deadline change and fines (MED): https://startupcafe.ro/e-factura-2026-oug-trenulet-a-modificat-termenul-de-transmitere-a-facturilor-ce-amenzi-risca-antreprenorii-daca-nu-l-respecta-si-ce-recomanda-un-contabil-93528
- KPMG TaxNewsFlash, Law 88/2026 B2C e-invoicing amendments (MED, July 2026): https://kpmg.com/us/en/taxnewsflash/news/2026/07/tnf-romania-amendments-to-e-invoicing-rules-for-b2c-transactions.html
- Fiscalitatea, PFA and e-Factura in 2025 (MED, partly superseded): https://www.fiscalitatea.ro/e-factura-este-obligatorie-pentru-pfa-uri-in-2025-24031/
- Contabilul.manager.ro, e-Factura codes 380/381/384/389/751 and storno vs credit note (MED): https://contabilul.manager.ro/a/29036/e-factura-ce-reprezinta-codurile-380-381-384-389-751-cand-se-folosesc-si-exemple-practice.html
- Fiscalitatea, e-Factura archiving obligations, 60-day availability, art. 319 paras (31), (32), (35) (MED, article dated 2022): https://www.fiscalitatea.ro/utilizarea-sistemul-ro-e-factura-firmele-sunt-obligate-sa-arhiveze-facturile-electronice-22042/
- Fiscalitatea, duplicate invoices blocked in e-Factura since January 2024 (MED): https://www.fiscalitatea.ro/finantele-anunta-imbunatatiri-pentru-ro-e-factura-nu-mai-pot-fi-introduse-facturi-duplicat-23164/
- ANAF code guide for invoices (HIGH, not fully read): https://static.anaf.ro/static/10/Anaf/Informatii_R/Ghid cod facturi_final v2.9.pdf
- SAP KB on SECTOR-RO rule for RO-B buyers (MED): https://userapps.support.sap.com/sap/support/knowledge/en/3752586
- OMFP 1366/2021 and OMFP 4092/2022 (HIGH, e-Factura technical/validation orders; located but not read): https://static.anaf.ro/static/10/Anaf/legislatie/OMF_1366_2021.pdf and https://static.anaf.ro/static/10/Anaf/legislatie/OMF_4092_2022.pdf
- VAT rates 21%/11% from 1 Aug 2025 and threshold 395,000 lei from 1 Sep 2025 (MED): https://www.ey.com/en_ro/technical/tax-alerts/ey-tax-alert-10-july-2025, https://www.capital.ro/plafonul-national-de-scutire-de-tva-pentru-intreprinderile-mici-va-creste-de-la-300-000-de-lei-la-395-000-de-lei-de-la-1-septembrie.html
- Infotva, exceeding the 395,000 lei VAT threshold (MED, sources conflict on deadline): https://infotva.manager.ro/articole/infotva/depasire-plafon-tva-de-395000-lei-pana-cand-trebuie-sa-solicitati-inregistrarea-in-scop-de-tva-24286.html
- Contabilul.manager.ro, PFA cash collection and cash register obligations (MED): https://contabilul.manager.ro/a/29971/pfa-care-incaseaza-numerar-de-la-persoane-fizice-atentie-la-obligatia-utilizarii-casei-de-marcat.html
- BNR rate for VAT base, secondary sources (MED, conflicting): https://www.curs-valutar-bnr.ro/articole/ce-curs-valutar-foloseste-anaf
- Numbering and storno guides (MED): https://www.avocatnet.ro/articol_26828/Cum-numerotam-facturile-si-celelalte-documente-financiar-contabile.html, https://www.fiscalitatea.ro/factura-storno-ce-este-in-ce-situatii-ai-nevoie-de-ea-si-studii-de-caz-utile-23017/
- Retention period (MED, conflicting 5 vs 10 years): https://contabilul.manager.ro/a/29603/cum-se-arhiveaza-corect-documentele-contabile-reguli-si-termene-legale-de-pastrare.html
- EN 16931 rounding rules BR-CO-15/17 (MED): https://docs.peppol.eu/tdd/sk/tdd-sk/trn-tdd/businessrule/BR-CO-15/, https://developer.vertexinc.com/einvoicing/docs/en-16931-rounding-amounts
- Items tagged `[LOW]` reflect general domain knowledge not verified in this research session.

---
*Pitfalls research for: Romanian invoicing / e-Factura app (PFA, non-VAT, VAT-ready)*
*Researched: 2026-12-14*
