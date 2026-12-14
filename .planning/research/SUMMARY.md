# Project Research Summary

**Project:** Romanian PFA invoicing and admin app (SmartBill alternative) with RO e-Factura
**Domain:** Romanian invoicing / light business admin, native mobile client + backend API, single user (non-VAT PFA, services only, VAT later)
**Researched:** 2026-12-14
**Confidence:** MEDIUM

## Executive Summary

This is a fiscal-grade invoicing system. A transactional core owns legal truth (gapless numbering, immutable issued snapshots, decimal VAT math). Asynchronous adapters surround it for the hostile outside systems: ANAF e-Factura, email, BNR and OCR. Experts build it as a modular monolith with an API process and a worker process on one PostgreSQL database. Every external side effect goes through a transactional outbox, and the mobile app is a thin online-first client. The recommended stack is TypeScript end to end: Expo SDK 58 (React Native 0.88.2) for mobile, Fastify 5 + Zod + Drizzle + PostgreSQL + pg-boss on a single cheap EU VPS, and a shared Zod contracts package. All fiscal logic lives on the server and the phone never talks to ANAF.

Three facts shape the roadmap more than any library choice. First, the ANAF OAuth authorization needs a desktop browser and a qualified-certificate USB token, with an HTTPS callback on the backend. Refresh tokens rotate and the chain breaks if one is lost, so the project needs a minimal web "Connect ANAF" page in v1 even though the product is mobile-first. ANAF developer-app registration has external lead time and should start in week one. Second, e-Factura is mandatory for this PFA even though it is non-VAT, with a 5 working-day upload deadline since 2026-01-01. A non-VAT seller needs VAT category `O`, and CIUS-RO Schematron rules reject invoices that pass XSD. Third, the fiscal rules have changed repeatedly (VAT 21%/11%, 395,000 lei ceiling, deadline, B2C Law 88/2026), so rates, VAT status and holidays must be effective-dated data, not constants.

The main risks are fiscal-correctness errors that cannot be undone once an invoice is validated at ANAF: number gaps or duplicates, mutable issued invoices, float money, wrong storno semantics, and auto-send before the pipeline is proven. Mitigations are structural and belong in the first phase: number allocation at issue inside one locked transaction, a by-value snapshot at issue, `decimal.js` with Postgres `NUMERIC`, two orthogonal state machines (fiscal vs transmission), and manual send before auto-send. Much of the legal detail rests on secondary sources and needs one accountant review, listed under Gaps.

## Key Findings

### Recommended Stack

Pin to Expo SDK 58's versions, not npm `latest`. `react-native@latest` (0.89) and `typescript@latest` (7.x) are both ahead of what SDK 58 supports, so use `typescript ~6.0.3` and let `npx expo install` choose React Native. Use a pnpm monorepo with `apps/mobile`, `apps/api`, `packages/contracts` (Zod) and `packages/fiscal` (pure VAT, UBL mapping and numbering rules, heavily unit-tested). Full detail is in `.planning/research/STACK.md`.

**Core technologies:**
- Expo SDK 58 + Expo Router + dev-client: mobile app. Best solo-dev DX, with a web target available later.
- Fastify 5 + Zod 4 + fastify-type-provider-zod: API with shared contracts and OpenAPI as a free by-product.
- PostgreSQL 17/18 + Drizzle 0.45.4 (not the 1.0 RC): system of record. Row locking gives gapless numbers and `NUMERIC` gives exact money.
- decimal.js: all money, VAT and FX math. Never JS floats.
- pg-boss 12: jobs, cron and outbox on Postgres, so no Redis.
- Own UBL 2.1 / CIUS-RO builder on xmlbuilder2 + fast-xml-parser: the XML is a legal artifact, so the code stays under your control. Use `anaf-ts-sdk` and `anaf-js` only as test oracles.
- pdfmake 0.3 with embedded Noto Sans or Roboto: PDFs with correct ș/ț glyphs and no headless browser.
- Resend (with a `MailPort` and SMTP fallback), jose and argon2 for auth, `node:crypto` AES-256-GCM for ANAF token storage.
- Docker Compose + Caddy on one EU VPS, with encrypted off-site backups and a tested restore.
- Later: Claude Haiku 5.5 vision with structured output for receipt OCR. Confirm image support first, and the user always confirms extracted data.

### Expected Features

**Must have (table stakes, v1):**
- Issuer profile with effective-dated VAT status, clients with a structured address (ISO county codes, Bucharest sectors) and CUI autofill from the ANAF public API, and a services catalog.
- Draft/issue/lock invoices with series and transactional numbering, fiscal PDF, and email send.
- Cancel and storno, proforma (separate series, non-fiscal) and receipt (cash only, with warnings), and payment tracking.
- e-Factura: CIUS-RO XML, upload (manual first, then auto), status polling, error display, and archive of the XML and signed ANAF ZIP.
- e-Factura: download of received invoices.
- Upload-deadline tracker with a Romanian holiday calendar, an audit trail, and immutable issued documents.
- Native mobile app on the shared backend, plus a minimal web ANAF-connect page.

**Should have (differentiators, v1.x):**
- VAT ceiling tracker (395,000 lei) and VAT switch wizard. Keep the data model ready from phase 1.
- Advance invoices, push notifications, registru-jurnal export, multi-currency with BNR, recurring invoices, payment reminders.

**Defer (v2+):**
- Expense OCR, bank reconciliation, reports and dashboards, accounting exports (Saga, WinMentor, Nexus), design customization, multi-language, SAF-T D406.
- Multi-user, multi-company and subscriptions.

**Anti-features:**
- Editing or deleting issued invoices.
- Manual number override.
- Stock and avize.
- Casa de marcat integration.
- Paid e-Factura intermediaries.
- Authoritative tax computation.

### Architecture Approach

A modular monolith with an API process and a worker process on one Postgres, communicating only through outbox and job rows. "Issue" is a single transaction: lock the draft, take the next number from a locked counter row, compute totals, freeze a by-value snapshot, flip the status, enqueue the PDF, e-Factura and email jobs, and write an audit event. PDF and XML are pure functions of the snapshot. The document's fiscal lifecycle (`draft -> issued -> cancelled|stornoed`) and its e-Factura transport state (`pending -> uploading -> processing -> ok|nok|...`) are separate, and payment status is derived. All outside systems sit behind ports (`AnafPort`, `MailPort`, `OcrPort`, `FxPort`, `StoragePort`) so the state machine can be tested with recorded fixtures. A tenancy seam (`company_id` everywhere, users separate from companies, composite uniqueness) is built from the first migration. No multi-tenant features are built.

**Major components:**
1. Document engine (calc, numbering, snapshot, lifecycle, audit) — the heart and the riskiest correctness area.
2. e-Factura module (pure XML builder, AnafClient, OAuth TokenManager, submission state machine, inbound sync) — XML first, transport after.
3. Outbox/job runner plus scheduler — durable, idempotent side effects. Cron only enqueues.
4. Master data (company, effective-dated VAT and rates, clients, catalog, series) — a prerequisite for issuing.
5. PDF and mailer — deterministic render from the snapshot, with a send log.
6. Payments and registers, then FX, expenses, reports (later).

### Critical Pitfalls

1. **Gaps, duplicates or mutable invoices** — A draft has no number. Allocate it inside the issue transaction with `SELECT ... FOR UPDATE` on a counter row, never a DB sequence. Make the idempotency key mandatory. Freeze a snapshot, enforce immutability with DB triggers, and store the exact XML and PDF bytes with a SHA-256.
2. **Float money and wrong VAT rounding** — Use `decimal.js` and `NUMERIC`, and a single server-side calc module. Clients call a preview endpoint. Add property tests against the EN 16931 BR-CO-15/17 totals.
3. **ANAF OAuth lifecycle** — Tokens are server-side only and encrypted. Authorize once on desktop through a backend page. Run a single-flight refresh job that writes both rotated tokens in one transaction. Track `refresh_expires_at` and alert at T-60, T-30 and T-7 days. Spike the real flow first, since it is the highest-uncertainty item.
4. **CIUS-RO rejection and wrong transmission handling** — Run local XSD and Schematron in CI with a fixture corpus, including the non-VAT `O` path, Bucharest SECTOR codes and individuals' 13 zeros. Persist the upload index before the HTTP call and reconcile via `stareMesaj` or `listaMesajeFactura` before any retry. Store the full ANAF error list, and allow fix-and-resend under the same number for rejected invoices.
5. **Deadline, VAT and rules hardcoded** — The deadline is 5 working days with a holiday table (including Orthodox Easter). Keep rates, VAT status and the threshold in dated tables, and put all fiscal rules in one dated module with a yearly review. Also: manual send before auto-send, a TEST banner, and a delay window.
6. **Archive loss** — ANAF keeps messages only about 60 days. Download and store the signed ZIP immediately, run inbound sync at least daily, never hard-delete, and test backup restore.

## Implications for Roadmap

The research agrees on the dependency chain: Foundation, then Master data, then Document engine, then PDF and email, then e-Factura (XML, then OAuth/transport, then inbound). The mobile slice follows once the document API is stable.

### Phase 1: Foundation and fiscal core
**Rationale:** Every later phase depends on the transaction, outbox and tenancy seams, and retrofitting `company_id`, snapshots or effective dating onto a populated fiscal schema is the costliest migration. Start the ANAF developer-app registration in parallel because of its external lead time.
**Delivers:** Monorepo and Postgres schema with `company_id`; auth and CompanyContext; job runner/outbox; storage port; OpenAPI contracts; clock and Romanian holiday calendar; a dated fiscal-rules module; `packages/fiscal` (decimal calc, VAT categories, rates by date); company profile with VAT status periods and series config; clients (structured address, `client_type`, CUI checksum); catalog; audit table; encrypted-secret utilities; deploy skeleton (Docker, Caddy, backups).
**Addresses:** Issuer profile, clients, catalog, effective-dated VAT, audit and immutability foundations.
**Avoids:** Pitfalls 1, 2, 7, 8, 11, 15, 16, 23 and 26.

### Phase 2: Document engine and documents
**Rationale:** This is the riskiest correctness area. Ship it with golden-file and concurrency tests before any ANAF complexity.
**Delivers:** Draft/issue lifecycle with transactional numbering and snapshot; invoice, proforma (own series, non-fiscal), receipt (cash-only warnings), cancel, and storno (380 with BT-25/26, pending accountant confirmation); payment records and derived status; fiscal PDF (pdfmake, diacritics golden test); email via the outbox with a send log; document list, duplicate and "invoice again". Include the SmartBill cutover plan with counter seeding.
**Uses:** Fastify, Drizzle, decimal.js, pdfmake, Resend, pg-boss.
**Implements:** Document engine, numbering, PDF, mailer, payments.
**Avoids:** Pitfalls 1, 2, 7, 9, 13, 14, 18 and 22.

### Phase 3: Mobile app vertical slice
**Rationale:** The mobile slice can begin as soon as the document API is stable (end of phase 2). It should not wait on e-Factura, and an early slice validates the platform and distribution costs.
**Delivers:** Expo dev-client app with login, biometric lock, clients, drafts, issue with preview and explicit confirm, PDF view and share, and idempotency keys on issue. Offline drafts only.
**Uses:** Expo SDK 58, react-query, react-hook-form with shared Zod, expo-secure-store.
**Avoids:** Pitfall 21 and client-side fiscal math.

### Phase 4: e-Factura outbound
**Rationale:** This is the core value and the highest risk. Prove XML correctness before any live submission, and prove OAuth before building transport on it.
**Delivers:**
- Pure UBL/CIUS-RO builder (non-VAT `O` and VAT `S` variants, B2C zeros, foreign routing) with local XSD and Schematron in CI and ANAF `validare` pre-flight.
- Backend "Connect ANAF" page and OAuth bootstrap, plus an encrypted TokenManager with single-flight refresh and a connection-health status.
- Upload, backoff polling, error mapping to Romanian messages, response ZIP archive, and a reconcile-before-retry state machine.
- Deadline tracker with countdown and alerts, manual send first, and a TEST/PROD banner. Auto-send comes last, off by default, behind a delay window.
- Storno upload.
**Addresses:** All e-Factura table-stakes outbound features.
**Avoids:** Pitfalls 3, 4, 5, 6, 10, 12, 19 and 25.

### Phase 5: e-Factura inbound and archive
**Rationale:** The 60-day ANAF retention window makes sync-and-archive time-critical once live, and it reuses the phase 4 auth and client.
**Delivers:** Scheduled `listaMesajePaginatieFactura` sync with dedupe on message ID, raw ZIP archive, tolerant parsing of Invoice and CreditNote with a "needs review" flag, outbound message reconciliation, an export-all ZIP, and push or email notices for new received invoices.
**Avoids:** Pitfalls 10 and 20.

### Phase 6: VAT-readiness and operations (v1.x)
**Rationale:** Real invoice data now exists, so this serves the stated plan to become a VAT payer.
**Delivers:** VAT ceiling tracker (alerts at 80% and 95%, warning at issue), VAT switch wizard, advance invoices, registru-jurnal export, and push notifications.

### Phase 7+: Later features
Multi-currency with BNR, recurring invoices and payment reminders, then expenses (fed by inbound sync first, OCR second), reports, accounting exports, and SAF-T as a separate subsystem. Each gets its own research and a product decision where noted.

### Phase Ordering Rationale

- Dependencies drive the order: tenancy, outbox, snapshot and dated rules must precede documents. Documents must precede XML. Proven XML must precede live transport.
- Storno of an uploaded invoice is itself an uploaded document. Ship storno for non-uploaded invoices in phase 2 and complete it in phase 4.
- Cancel conflicts with auto-upload, because the cancel window ends at upload. Hence manual send first and an auto-send delay window later.
- Splitting PDF and email (phase 2) from e-Factura (phase 4) exercises the job pipeline end to end before ANAF complexity arrives.
- Currency and rate columns are in the phase 1 and 2 schema even though multi-currency ships later, so the data stays migration-safe.

### Research Flags

Phases likely needing deeper research (`/gsd-plan-phase --research-phase <N>`):
- **Phase 4 (e-Factura outbound), highest:**
  - Real ANAF OAuth registration and token lifetimes. The sources conflict (1 hour vs 90/365 days). Get the official registration PDF.
  - Current CIUS-RO and Schematron versions, and the host (`api.anaf.ro` vs `webserviceapl.anaf.ro`).
  - The `validare` endpoint and its quotas, the non-VAT `O` mapping, the storno code (380/381/384), and B2C/PFA obligations after Law 88/2026.
- **Phase 2 (documents), moderate:** one accountant review covering mandatory PDF content, the non-VAT mention, storno convention, series and numbering decision text, and chitanta/cash rules. Also run a pdfmake diacritics test.
- **Phase 5 (inbound):** ANAF message and list limits, and the retention window.
- **Phase 7+ BNR/multi-currency:** needs a fiscal decision on which rate applies for VAT vs income tax.
- **Phase 7+ OCR, exports and SAF-T:** vision support and accuracy testing, per-target formats, and whether D406 applies.

Phases with standard patterns (skip research-phase):
- **Phase 1:** standard monorepo, Postgres, outbox and auth patterns. Only the numbering decision text needs the accountant.
- **Phase 3:** well-documented Expo and react-query patterns. Verify monorepo Metro config and EAS or Apple/Google costs when scaffolding.
- **Phase 6:** mostly derived from existing data, pending accountant sign-off on which revenue counts toward the ceiling.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | MEDIUM-HIGH | Versions were read from the npm registry and Expo's bundled manifest on research day (HIGH). ANAF API behavior is MEDIUM because official pages are thin and the community references conflict on token lifetimes. Hosting prices are LOW. |
| Features | MEDIUM | Legal scope and dates are consistent across several Romanian tax sources, but primary legal texts and the ANAF code guide were not read. Competitor data is LOW. |
| Architecture | MEDIUM-HIGH | The patterns are standard and HIGH. ANAF specifics are MEDIUM, with a host discrepancy and unverified limits. Fiscal edge cases are LOW-MEDIUM. |
| Pitfalls | MEDIUM | Most items are backed by multiple secondary sources. Items tagged `[VERIFY]` or `[LOW]` need the accountant or primary text. |

**Overall confidence:** MEDIUM

### Gaps to Address

- **ANAF OAuth official facts** (token lifetimes, registration steps, callback rules, whether registration needs the user's own certificate): obtain ANAF's registration PDF and run a hands-on spike at the start of phase 4. Design for the worst case of proactive refresh and atomic persistence.
- **CIUS-RO and Schematron current versions, validation endpoint and quotas, and API host:** pin from the Ministry of Finance technical page at the start of phase 4. Keep the base URL as config.
- **UBL mapping for a non-VAT PFA and later VAT registration:** category `O` with VATEX or BT-22, and the RO prefix on the seller ID. Verify against the ANAF validator.
- **Storno convention** (380 negative vs 381 vs 384) and how D394 reports it: accountant decision before phase 2 finishes and confirmed in phase 4.
- **Exact non-VAT invoice mention and ORC/trade-register number:** accountant, before the PDF template is final.
- **Current deadline and fine text, and B2C/PFA obligations after Law 88/2026:** confirm before coding and keep the day count as a config constant.
- **Retention period** (5 vs 10 years): default to 10 years and append-only storage. Confirm with the accountant.
- **VAT ceiling counting rules and registration deadline:** accountant, before phase 6.
- **Cash register obligation for the user's CAEN code, and chitanta limits:** accountant, in phase 2.
- **BNR hostname and archive filenames, and which rate applies for VAT vs income tax:** resolve before multi-currency.
- **Haiku 5.5 image-input support and Romanian receipt accuracy:** check with the Models API before OCR.
- **Apple Developer / Play account, EAS build quota, and hosting price and availability:** volatile, so re-check at phase 3 and at deployment. Choose an EU region.
- **Accounting export formats and D406 SAF-T:** not researched, so they need their own phases.

## Sources

### Primary (HIGH confidence)
- npm registry (queried 2026-12-14) — all version numbers; Expo SDK 58 changelog and `bundledNativeModules.json` — RN 0.88.2, React 19.3.0, Node requirements.
- ANAF official pages (`url_eFactura.html`, `servicii_oauth.html`) — endpoint paths, `logincert.anaf.ro` IdP, qualified certificate requirement. Thin on parameters and limits.
- Node.js release table — v24 LTS.

### Secondary (MEDIUM confidence)
- anafpy e-Factura and OAuth references (community, says live-probed 2026) — endpoints, limits, token lifetimes, rotation, 60-day retention.
- Contapp, LookupTax, Sovos, KPMG, Startupcafe, Fiscalitatea, contabilul.manager.ro — e-Factura scope, dates, OUG 89/2025, Law 88/2026, storno, retention, cash rules.
- EY, PwC, DLA Piper and Capital.ro — VAT rates 21%/11% and the 395,000 lei ceiling.
- BNR XML feed page, Resend pricing, the Peppol and Vertex EN 16931 rounding references, and the SAP SECTOR-RO note.

### Tertiary (LOW confidence)
- Third-party validators (demoanaf.ro, ediconnect.ro) — CIUS-RO 1.0.1 / ro16931-ubl 1.0.9. Verify against the Ministry of Finance page.
- Hetzner price posts, competitor comparison pages and app-store listings.
- The cached Anthropic API reference for Haiku 5.5 pricing and image support.
- PDF library comparisons, since none tested Romanian diacritics.

---
*Research completed: 2026-12-14*
*Ready for roadmap: yes*
