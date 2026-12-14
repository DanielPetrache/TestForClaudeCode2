# Architecture Research

**Domain:** Romanian invoicing / business-admin app with RO e-Factura (ANAF SPV) integration; native mobile client + backend API (+ web client later); single user/company now, multi-tenant kept as an option
**Researched:** 2026-12-14
**Confidence:** MEDIUM (general structure and patterns: HIGH from domain-standard practice; ANAF API specifics: MEDIUM, cross-checked official ANAF page + third-party reference but several details unverified against official PDFs; fiscal-rule edge cases: LOW-MEDIUM, flagged for phase-level research)

Code examples use TypeScript for illustration only. The stack decision belongs to STACK.md; every pattern here is stack-independent.

## Standard Architecture

### The core idea

Invoicing systems with e-Factura converge on one shape: a **transactional core that owns fiscal truth** (documents, numbering, immutable snapshots) surrounded by **asynchronous adapters** that talk to hostile or slow outside systems (ANAF, SMTP, OCR, BNR). The request path never waits on an outside system. Everything that has a side effect on the outside world is driven from a durable outbox/job table, so a crash or ANAF outage never loses or duplicates a fiscal action.

For this project the recommended form is a **modular monolith with two entrypoints (API process + worker process) on one PostgreSQL database**. No microservices, no Redis, no message broker: the cost constraint (cheaper than SmartBill) and single-user scale make a Postgres-backed job queue the right call.

### System Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                           CLIENT LAYER                               │
│  ┌────────────────────┐   ┌──────────────────────────────────────┐   │
│  │  Native mobile app │   │ Web client (later) + minimal server- │   │
│  │  (thin, online-    │   │ rendered "ANAF authorize" page       │   │
│  │  first, camera/OCR)│   │ (needed in v1: cert step, see below) │   │
│  └─────────┬──────────┘   └─────────────────┬────────────────────┘   │
│            └──────────── HTTPS / JSON (OpenAPI contract) ──┘          │
├──────────────────────────────────────────────────────────────────────┤
│                  API PROCESS (stateless, request path)               │
│  ┌──────────┐ ┌───────────┐ ┌────────────┐ ┌───────────┐ ┌────────┐  │
│  │ Auth &   │ │ Master    │ │ DOCUMENT   │ │ Payments  │ │Reports │  │
│  │ Company  │ │ data      │ │ ENGINE     │ │ & cash/   │ │(read   │  │
│  │ context  │ │ (clients, │ │ (+Numbering│ │ bank      │ │ models)│  │
│  │ (tenant- │ │ catalog,  │ │ +VAT/totals│ │ registers │ │        │  │
│  │ ready)   │ │ VAT hist.)│ │ +snapshots)│ │           │ │        │  │
│  └────┬─────┘ └─────┬─────┘ └─────┬──────┘ └─────┬─────┘ └───┬────┘  │
│       └─────────────┴─────────────┼──────────────┴───────────┘       │
│                                   │ same DB transaction              │
│                          ┌────────▼─────────┐                        │
│                          │ OUTBOX / JOBS    │ (rows written atomically│
│                          │ table            │  with the fiscal change)│
├──────────────────────────┴────────┬─────────┴─────────────────────────┤
│                  WORKER PROCESS (same codebase)                      │
│  ┌──────────┐ ┌───────────┐ ┌───────────┐ ┌─────────┐ ┌───────────┐  │
│  │ PDF      │ │ Email     │ │ e-FACTURA │ │ Scheduler│ │ OCR /     │  │
│  │ renderer │ │ sender    │ │ module    │ │ (recurr.,│ │ expense   │  │
│  │          │ │           │ │ (XML, auth│ │ reminders│ │ ingest    │  │
│  │          │ │           │ │ submit,   │ │ BNR, tok.│ │ (later)   │  │
│  │          │ │           │ │ poll,sync)│ │ refresh) │ │           │  │
│  └────┬─────┘ └─────┬─────┘ └─────┬─────┘ └────┬─────┘ └─────┬─────┘  │
├───────┼─────────────┼─────────────┼────────────┼─────────────┼────────┤
│                          PERSISTENCE                                 │
│  ┌──────────────┐  ┌────────────────┐  ┌───────────────────────────┐ │
│  │ PostgreSQL   │  │ Object storage │  │ Secrets (encrypted columns│ │
│  │ (system of   │  │ (PDF, ANAF zip,│  │ / env key): ANAF client   │ │
│  │ record, jobs)│  │ XML, receipts) │  │ secret + rotating tokens  │ │
│  └──────────────┘  └────────────────┘  └───────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
        External: ANAF (api.anaf.ro / logincert.anaf.ro), BNR XML feed,
        SMTP/transactional email, OCR provider, push (FCM/APNs, optional)
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| **Auth & Company context** | Authenticate user; resolve `company_id` for every request; membership table (user -> company -> role). Single company seeded now. | Short-lived access token + refresh token (or session); request-scoped `CompanyContext` injected into every service call. |
| **Master data** | Company profile (CUI, reg. com., address, IBANs), **VAT status as dated periods**, clients (with CUI/CNP, address, e-mail), service/item catalog, tax-rate table with effective dates. | Plain CRUD modules. Optional ANAF public CUI lookup for client autofill. |
| **Document engine** | One generic engine for invoice, proforma, receipt, storno; per-type rules plugged in. Owns the **draft -> issued -> (cancelled/stornoed)** lifecycle, line/VAT/total computation, and the **immutable snapshot** taken at issue. | Domain module with a state machine and pure calculation functions; single source of totals (clients never compute). |
| **Numbering service** | Allocates the next number in a series **gaplessly at issue time**, inside the issue transaction. Series config per document type (and per company). | Counter row per (company, series) locked with `SELECT ... FOR UPDATE`. Never a DB sequence. |
| **e-Factura module** | Builds UBL 2.1 / CIUS-RO XML from an issued snapshot; manages ANAF OAuth tokens; uploads; polls status; syncs inbound and outbound messages; stores signed ANAF artifacts. | Ports-and-adapters: `XmlBuilder` (pure), `AnafClient` (HTTP), `TokenManager`, `SubmissionService`, `InboundSync`. |
| **Outbox / job runner** | Durable, retryable background work; guarantees "fiscal change committed" implies "side effect eventually happens exactly once at the app level". | Postgres-backed queue (e.g. pg-boss / graphile-worker class of library, or hand-rolled `jobs` table with `FOR UPDATE SKIP LOCKED`). |
| **Scheduler** | Time-driven work: recurring invoices, payment reminders, ANAF inbound sync, token refresh, BNR rate fetch, e-Factura deadline watchdog. | Cron-style triggers that only **enqueue jobs**; all real work runs in normal jobs. |
| **PDF renderer** | Deterministic PDF from `(document snapshot, template version)`. Stored at issue time. | HTML template -> PDF, or a programmatic PDF library; Romanian diacritics fonts embedded. Pure function over the snapshot. |
| **Email sender** | Send document PDFs and reminders; record delivery attempt/outcome. | Outbox-driven job -> SMTP / transactional provider behind an interface. |
| **OCR / expense ingest** (later) | Photo -> text -> draft expense for user confirmation. | Image uploaded to storage; async job calls OCR provider adapter; result is a **draft** expense, never auto-posted. |
| **Payments & registers** | Payment records allocated to invoices; derive paid/partial/overdue; cash register and bank register as ledger views. Receipts (chitanta) are generated from cash payments. | `payments` + `payment_allocations` tables; registers are queries over them. |
| **Reporting** | Sales, collections, overdue, registers, dashboards, accounting exports. | SQL views/queries on the same DB first; materialized views only when measured slow. |
| **FX rate service** (later) | BNR daily rate with cache; rate and date **stored on the document**. | Daily job pulls BNR XML; `fx_rates` table; never fetch live during issue. |
| **Audit log** | Append-only record of fiscal-relevant events (issue, send, ANAF response, storno). | `audit_events` table written in the same transaction as the change. |
| **Storage adapter** | PDFs, ANAF response zips, received-invoice XML, receipt photos. Keep >= retention period (accounting records are kept for years). | S3-compatible interface with local-disk implementation for dev/cheap hosting. |

## Recommended Project Structure

Monorepo, one backend codebase producing two runnable processes.

```
repo/
├── apps/
│   ├── api/                    # HTTP entrypoint: routing, auth middleware, DTO validation
│   ├── worker/                 # Job-runner entrypoint: same modules, no HTTP (except health)
│   ├── mobile/                 # Native app (thin client)
│   └── web/                    # Later; plus the tiny authorize-callback page from v1
├── packages/
│   ├── contracts/              # OpenAPI spec + generated client types (single API contract for mobile+web)
│   └── domain-fixtures/        # Golden invoices (JSON snapshot -> expected XML/PDF) shared by tests
├── server/src/                 # (or apps/api/src/modules; layout is the point)
│   ├── modules/
│   │   ├── identity/           # users, sessions, company membership
│   │   ├── company/            # company profile, VAT periods, bank accounts, series config
│   │   ├── clients/            # customers, ANAF CUI lookup
│   │   ├── catalog/            # services/items, tax rates (with effective dates)
│   │   ├── documents/          # lifecycle, calc, snapshot, state machine  (the heart)
│   │   │   ├── calc/           # pure: lines -> VAT breakdown -> totals (rounding rules here only)
│   │   │   ├── numbering/      # series counters, gapless allocation
│   │   │   ├── types/          # invoice, proforma, receipt, storno rule sets
│   │   │   └── snapshot/       # freeze seller/buyer/rates at issue
│   │   ├── payments/           # payments, allocations, registers
│   │   ├── efactura/
│   │   │   ├── xml/            # pure: snapshot -> UBL/CIUS-RO XML; parser for inbound XML
│   │   │   ├── anaf-client/    # HTTP: upload, stareMesaj, listaMesaje*, descarcare, rate-limit aware
│   │   │   ├── auth/           # OAuth token manager, encrypted storage, refresh job
│   │   │   ├── submission/     # outbound state machine, polling, reconciliation
│   │   │   └── inbound/        # received-invoice sync, dedupe, link to expenses
│   │   ├── pdf/                # templates + renderer
│   │   ├── mailer/             # compose + send + delivery record
│   │   ├── fx/                 # BNR fetcher + rate lookup (later)
│   │   ├── expenses/           # suppliers, expenses, OCR intake (later)
│   │   ├── reports/            # query services (later)
│   │   ├── scheduler/          # recurring definitions, reminders, cron registrations
│   │   └── audit/              # append-only events
│   ├── platform/
│   │   ├── db/                 # connection, migrations, transaction helper, tenant scoping
│   │   ├── jobs/               # queue wrapper, outbox relay, retry policy
│   │   ├── storage/            # object-store port + adapters
│   │   ├── crypto/             # envelope encryption for ANAF secrets
│   │   └── clock/              # injectable clock (tests, RO working-day/holiday calendar)
│   └── main-api.ts / main-worker.ts
└── docs/adr/                   # decisions: numbering, snapshot, outbox, tenancy
```

### Structure Rationale

- **`documents/` owns calc, numbering, snapshot together:** they must commit in one transaction; splitting them across services would make gapless numbering and immutability impossible to guarantee.
- **`efactura/xml/` is a pure function and has no I/O:** it can be tested exhaustively with golden files and ANAF's validation endpoints without a network or a token. This is where most "legally invalid invoice" bugs live.
- **`anaf-client/` isolated from `submission/`:** ANAF is slow, rate-limited and quirky; keeping HTTP behind a port lets you replay recorded responses in tests and swap the base URL (test vs prod) by config.
- **`platform/` vs `modules/`:** modules never import each other's internals, only public service interfaces; this is what makes later extraction (or tenant sharding) cheap.
- **Single `contracts` package:** mobile and the future web client consume the same OpenAPI-generated types so the web client later costs only UI work.

## Architectural Patterns

### Pattern 1: Issue-as-one-transaction with immutable snapshot

**What:** "Issue" is a single DB transaction that (1) validates the draft, (2) locks the series counter row and takes the next number, (3) computes final totals, (4) freezes a snapshot of seller, buyer, VAT regime, rates, exchange rate and lines into the document, (5) flips status to `issued`, (6) writes outbox rows for PDF, e-Factura submit and e-mail, (7) writes an audit event. After commit the document is never mutated.
**When to use:** Always, for every fiscal document. Drafts are freely editable and carry **no number**.
**Trade-offs:** Slightly more code than "save and number on create"; eliminates gaps from abandoned drafts, makes reprinting identical years later, and makes storno/e-Factura reproducible. Row lock on the counter serializes issuing per series, which is irrelevant at this scale.

**Example:**
```typescript
async function issueInvoice(ctx: CompanyContext, draftId: string) {
  return db.tx(async (tx) => {
    const draft = await documents.lockDraft(tx, ctx.companyId, draftId);   // FOR UPDATE
    assertIssuable(draft);                                                  // type rules, VAT regime
    const num = await numbering.next(tx, ctx.companyId, draft.seriesId);    // UPDATE ... RETURNING
    const snapshot = await snapshots.freeze(tx, ctx, draft);                // seller/buyer/vat/fx copied BY VALUE
    const totals = calc.compute(snapshot.lines, snapshot.vatRegime);        // single source of totals
    await documents.markIssued(tx, draft.id, { num, snapshot, totals });
    await outbox.enqueue(tx, [
      { kind: "pdf.render", docId: draft.id },
      draft.requiresEfactura && { kind: "efactura.submit", docId: draft.id },
    ]);
    await audit.record(tx, ctx, "document.issued", draft.id);
  });
}
```

### Pattern 2: Two orthogonal state machines (document vs e-Factura transport)

**What:** Keep the document's fiscal lifecycle separate from its ANAF delivery state. Document: `draft -> issued -> {cancelled (only if never accepted) | stornoed}`. e-Factura: `not_required | pending | uploading | uploaded(index) | processing | ok | nok | failed_transport | expired`. Payment status is a third, **derived** value (from allocations), not stored as an editable flag.
**When to use:** Always. Conflating them is the most common modelling error: a `nok` from ANAF must not change the invoice's number or fiscal identity, and a payment must not change its e-Factura state.
**Trade-offs:** More columns/tables; far fewer impossible states. UI shows a compact combined badge computed from the three.

### Pattern 3: Transactional outbox + idempotent jobs for every external call

**What:** Never call ANAF, SMTP or OCR in the request. Write a job row in the same transaction as the business change; a worker claims it (`SKIP LOCKED`), performs the call, records the outcome, and retries with backoff. Every job carries an idempotency key derived from the business object (e.g. `efactura.submit:{documentId}:{attempt-group}`).
**When to use:** All side effects. This is what makes "send to SPV automatically" reliable.
**Trade-offs:** Eventual consistency (user sees "sending..."); needs a status surface in the app. Worth it: ANAF outages and 15-minute indexing lags are normal.

**ANAF-specific caution (inference, MEDIUM):** ANAF's `upload` is not documented as idempotent. Persist the attempt row **before** the HTTP call; if the call fails ambiguously (timeout after send), do not blindly retry. First reconcile via `listaMesajeFactura` (outbound `T` messages) to see whether the upload landed, then retry only if absent.

### Pattern 4: Ports-and-adapters around every outside system

**What:** `AnafPort`, `MailPort`, `OcrPort`, `FxPort`, `StoragePort`, `PdfPort` as small interfaces; real adapters in `platform/` or the module; fakes for tests.
**When to use:** All five external integrations. Especially ANAF: its test environment is limited (validation/PDF-transform endpoints are reported prod-only), so a recorded-fixture fake is how you test the state machine deterministically.
**Trade-offs:** A thin extra layer. Overkill for pure-CRUD modules, so don't apply it to master data.

### Pattern 5: Tenant-ready single-tenant ("tenancy seam")

**What:** Build single-tenant behaviour, but put the seams in on day one so multi-tenant becomes a data-and-auth change, not a rewrite:
1. **`company_id NOT NULL` on every business table** (documents, series, counters, clients, catalog, payments, jobs, audit, tokens, files). One company row is seeded.
2. **Users are separate from companies:** `users` + `company_members(user_id, company_id, role)`. v1 has one row; the login flow already resolves "active company".
3. **Request-scoped `CompanyContext`** is a mandatory parameter of every service/repository function (no ambient global company). A repository helper adds `WHERE company_id = $1` automatically; add a lint/test that fails on queries against tenant tables without it.
4. **All uniqueness constraints are composite with `company_id`:** `(company_id, series, number)`, `(company_id, client_cui)`, etc.
5. **Per-company configuration, not global env:** numbering series, VAT periods, ANAF token set, mail identity, PDF template live in company-scoped rows.
6. **Storage keys and job payloads are prefixed/tagged with `company_id`.**
7. **Do NOT build now:** tenant admin UI, billing/subscriptions, per-tenant databases, RLS policies in production, invitation flows. Add Postgres Row-Level Security later as defence-in-depth if it becomes a product (the column discipline above makes it a migration, not a refactor).
**When to use:** From the first migration. Retrofitting `company_id` onto a populated fiscal schema with unique-number constraints is the painful, risky migration this prevents.
**Trade-offs:** ~5% extra discipline now; avoids the single largest "second product" rewrite.

### Pattern 6: Effective-dated fiscal reference data

**What:** VAT rates, the company's VAT status (non-payer -> payer), and series configuration are **rows with `valid_from`/`valid_to`**, never constants or booleans. Documents snapshot the applied rate/regime.
**When to use:** Required here: Romania changed the standard VAT rate from 19% to 21% and merged reduced rates (5%/9%) into 11% on 1 August 2025 (Law 141/2025); the small-business VAT exemption ceiling moved from 300,000 to 395,000 lei from 1 September 2025 (sources: EY/PwC/DLA Piper/ANAF material, MEDIUM). The user may also become VAT-registered, which flips invoice content (VAT lines, exemption mention for non-payers, different e-Factura tax category codes).
**Trade-offs:** Slightly more lookup code; makes "VAT support from the start" real instead of a bolt-on.

## Data Flow

### Request flow (synchronous path)

```
[Mobile/Web action]
    ↓
[API: auth -> CompanyContext -> DTO validation]
    ↓
[Module service] → [Repository (company-scoped)] → [PostgreSQL TX]
    ↓                                                    │ also writes outbox/audit rows
[Response: document id, number, status="issued", efactura="pending"]
    ↑                                                    ↓
(client polls or receives push for async status)   [Worker picks up jobs]
```

The API returns as soon as the transaction commits. PDF, e-Factura and e-mail progress asynchronously and are reflected as status fields.

### State management (clients)

Server is authoritative; the mobile app is a thin, **online-first** client with a cache for lists and for **offline drafts only**. It never allocates numbers, computes fiscal totals, or issues offline. Totals preview calls a `POST /documents/preview` endpoint (same `calc` module) so web and mobile never diverge.

### Key Data Flows

1. **Issue -> PDF -> e-mail -> e-Factura (outbound):**
   `issue TX commits` -> outbox: `pdf.render` -> stores PDF -> (if user chose "send now") `mail.send` with PDF attached; in parallel `efactura.submit`: build XML from snapshot -> optional pre-validation -> upload to ANAF -> store `index_incarcare` -> `efactura.poll` jobs (exponential backoff, within per-message query limits) -> terminal `ok` or `nok` -> download response ZIP via `descarcare` -> store **signed ANAF XML + signature as the legal artifact** -> update e-Factura state -> push/notify user. On `nok`: surface ANAF error text, let user fix and resubmit while keeping the same fiscal document identity (decision to confirm in phase research, see Pitfalls).

2. **Inbound (received invoices):**
   Scheduler enqueues `efactura.inbound-sync` (at least daily, plus on-demand button) -> `listaMesajePaginatieFactura` with `filtru=P` over a sliding window (ANAF retains messages ~60 days, so the window must always overlap the last successful sync) -> dedupe on ANAF message id -> `descarcare` each new one -> store raw ZIP/XML -> parse UBL -> `received_invoices` row -> (later) propose an expense draft linked to supplier. The same sync also reconciles outbound `T`/`E`/`R` messages (errors, buyer messages).

3. **ANAF authentication:**
   One-time bootstrap by a human with the qualified digital certificate: browser -> `logincert.anaf.ro/anaf-oauth2/v1/authorize` -> redirect to **our backend HTTPS callback** -> exchange `code` (must be exchanged within ~60 s) -> store access + refresh tokens encrypted. Afterwards a `token.refresh` job renews **headlessly with no certificate**, and **both tokens rotate on every refresh and must be persisted atomically**. Reported lifetimes: access token ~90 days, refresh token ~365 days (third-party source, MEDIUM; verify in phase). The certificate ceremony therefore recurs about yearly or after revocation, so the app needs an "e-Factura connection health" status and an expiry warning ~30 days ahead.

4. **Recurring invoices (later):**
   Scheduler tick -> for each active recurrence due -> create a **draft** from template, then either leave it as a draft for review or invoke the same `issueInvoice` path (config per recurrence). Recurrence stores `next_run_at`; creation is idempotent per (recurrence, period) via a unique constraint so a retried tick cannot double-bill.

5. **Payments -> receipts -> reminders:**
   Record payment (bank/cash) -> allocate to invoice(s) -> derived status paid/partial; cash payment may generate a **receipt** through the same document engine/numbering with its own series. Scheduler scans overdue invoices (due date passed, unallocated balance) -> reminder jobs -> e-mail with a record in a `reminders` log (no duplicate within a configured interval).

6. **Expense OCR (later):**
   Mobile captures photo -> uploads to storage -> `ocr.extract` job -> provider adapter returns fields + confidence -> creates **draft** expense -> user confirms/edits in app -> posted to registers/reports. The e-Factura inbound flow (flow 2) is a second, cheaper and more accurate source of supplier-invoice expenses and should be prioritized before OCR.

7. **FX (later):**
   Daily job (BNR publishes shortly after 13:00 on banking days; XML feed, no auth, multipliers e.g. per 100 HUF) -> `fx_rates`. When issuing a non-RON document the engine reads the stored rate for the issue/supply date and snapshots it; e-Factura then needs the VAT amount expressed in RON in addition (verify the exact CIUS-RO field in phase research).

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 1 company (now) | Modular monolith, one small VM or container platform, one Postgres, one worker. Local-disk or free-tier S3-compatible storage. Daily DB dump + storage backup is the only "scaling" work; **backups matter more than throughput** because lost invoices are a fiscal problem. |
| 10s-1,000 companies | Same architecture. Turn on RLS as a safety net; per-company job fairness (limit concurrent jobs per company); add worker replicas (SKIP LOCKED already supports it). ANAF limits are per CUI so they do not couple tenants, except the global 1000 req/min on the shared host; centralize rate limiting in `anaf-client`. |
| 10k+ companies | Read replica for reports; move PDF rendering to a separate worker pool (CPU heavy); partition `documents`/`audit` by company or date; consider a dedicated queue broker only if Postgres queue latency is measured as a problem. Still not microservices. |

### Scaling Priorities

1. **First bottleneck:** PDF rendering CPU/memory (headless-browser style renderers are heavy). Fix: lighter renderer or separate worker pool; PDFs are generated once at issue, never per view.
2. **Second bottleneck:** ANAF quotas and indexing lag. Fix: centralized, per-CUI rate limiter in `anaf-client`; prefer `listaMesajePaginatieFactura` for sync; poll with backoff.
3. **Third:** Reporting queries on the transactional DB. Fix: indexed views -> materialized views -> replica, in that order, only when measured.

## Anti-Patterns

### Anti-Pattern 1: Database sequence / auto-increment as the invoice number

**What people do:** `invoice_number = nextval('seq')` or number assigned at draft creation.
**Why it's wrong:** Sequences skip values on rollback and crashes; abandoned drafts leave gaps. Romanian rules require a continuous, chronological numbering within a series, so gaps invite questions during inspection.
**Do this instead:** Allocate at issue time inside the issue transaction via a locked counter row; keep numbers off drafts; a cancelled issued document keeps its number and status `cancelled` (or gets a storno), it is never deleted or reused.

### Anti-Pattern 2: Rendering an issued invoice from live master data

**What people do:** Store `client_id` and re-join client/company/rates at PDF or XML time.
**Why it's wrong:** Editing a client's address or the company's VAT status silently changes historical invoices; reprints and e-Factura XML diverge from what was sent.
**Do this instead:** Snapshot by value at issue; PDF and XML are pure functions of the snapshot (plus template version).

### Anti-Pattern 3: Calling ANAF synchronously in the issue request

**What people do:** "Issue" button -> upload to ANAF -> wait for status -> respond.
**Why it's wrong:** ANAF can be slow or down; the user sees spurious failures; retries risk double submission; a crash mid-call loses state.
**Do this instead:** Commit first, submit from the worker, show `Sending...` then final state.

### Anti-Pattern 4: Treating the PDF as the fiscal original

**What people do:** Archive only the pretty PDF.
**Why it's wrong:** For RO e-Factura the structured XML and ANAF's signed response are the legally relevant artifacts; the PDF is a presentation. ANAF messages are only retained ~60 days and the download endpoint then returns an error body, so an un-downloaded response is permanently lost.
**Do this instead:** Always download and store the response ZIP (original XML plus ANAF signature) right after `ok`/`nok`, and run the inbound sync often enough that the 60-day window can never be missed.

### Anti-Pattern 5: Polling and downloading without regard for ANAF quotas

**What people do:** Tight polling loop on `stareMesaj`; repeated re-downloads.
**Why it's wrong:** Reported limits: `stareMesaj` ~100 queries/message/day, `descarcare` ~10 downloads/message/day, `listaMesajeFactura` ~1,500/day per CUI, global ~1,000 requests/minute; repeated over-limit calls can get an application blocked (third-party reference, MEDIUM; confirm against ANAF docs).
**Do this instead:** Backoff schedule (e.g. 30 s, 2 min, 10 min, then hourly), download once and persist, and a rate limiter in the client wrapper.

### Anti-Pattern 6: Fiscal math on the client (or in more than one place)

**What people do:** Mobile computes VAT/totals for display, server recomputes for storage, web does it a third way.
**Why it's wrong:** Rounding differences produce a total on screen that differs from the PDF/XML by a bani; e-Factura validation can reject inconsistent totals.
**Do this instead:** One `calc` module on the server (use decimal/integer-minor-unit arithmetic, never binary floats); clients call a preview endpoint.

### Anti-Pattern 7: Premature multi-tenancy

**What people do:** Build org management, per-tenant schemas/databases, subscription logic before the product decision.
**Why it's wrong:** Large effort for a hypothetical; contradicts the PROJECT.md constraint.
**Do this instead:** The tenancy seam (Pattern 5) only: `company_id` everywhere, users separate from companies, context object, composite constraints.

### Anti-Pattern 8: Offline invoice issuing on mobile

**What people do:** Issue locally and sync later.
**Why it's wrong:** Numbers must be allocated centrally and gaplessly; offline issuing creates number collisions and legally ambiguous dates.
**Do this instead:** Offline drafts OK; issuing requires connectivity.

### Anti-Pattern 9: Storing ANAF secrets and tokens casually

**What people do:** Plain-text tokens in a config table; overwrite the refresh token non-atomically.
**Why it's wrong:** The token grants upload/download for the whole e-Factura service for the company (reported as no granular scopes); headless revocation is reportedly not possible, so leakage is serious; losing the newest rotated refresh token breaks the chain and forces a new certificate ceremony.
**Do this instead:** Envelope-encrypt at rest, persist both new tokens in one transaction before using them, log token lifecycle (not values), alert before expiry.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| **ANAF e-Factura REST** (`upload`, `stareMesaj`, `listaMesajeFactura`, `listaMesajePaginatieFactura`, `descarcare`, plus public `validare`/`transformare`) | Worker-only `AnafClient`, OAuth2 bearer, configurable base URL (test vs prod), rate-limited, outcome logged per call | Official ANAF page lists production URLs on `webserviceapl.anaf.ro/prod/FCTEL/rest/...` (test = `/test/`); a third-party reference documents `api.anaf.ro/{prod|test}/FCTEL/rest/...` for the OAuth-bearer mode. **Host discrepancy: make base URL config and verify in the e-Factura phase.** Upload params include `standard` (UBL), `cif`; B2C has its own variant. States: `in prelucrare`, `ok`, `nok`. Lists: 500/page cap, 60-day window, indexing lag up to ~15 min, clock-skew sensitive. Validation/PDF-transform endpoints reported prod-only and WAF-fragile. |
| **ANAF OAuth** (`logincert.anaf.ro/anaf-oauth2/v1/authorize|token`) | Backend-hosted HTTPS callback; Basic auth with client id/secret; `token_content_type=jwt`; refresh headless | Authorization step needs the **qualified digital certificate in a desktop browser**, so the v1 needs a minimal web page/redirect flow even though the product is "mobile-first". Developer app registration on the ANAF portal has lead time: start early. Callback must be `https`. |
| **BNR FX feed** (`nbrfxrates.xml`) | Daily job + cache table | Official XML, no key, ~13:00 banking days; normalize per-unit multipliers; RON absent (base). |
| **Email** | `MailPort` -> SMTP or transactional provider (free tier) | Record provider message id; handle bounces later. Sender identity per company. |
| **OCR** (later) | `OcrPort`, async job; provider decided in later phase | Mobile on-device ML (zero server cost) vs server provider: decide with cost data. Output always lands as a draft needing confirmation. |
| **Push notifications** (optional) | FCM/APNs from worker on state changes | Useful for "e-Factura accepted/rejected" and token-expiry warnings; polling fallback is fine for v1. |
| **ANAF public CUI lookup** | Optional client autofill | Nice-to-have; not on the critical path. |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Mobile/Web <-> API | REST/JSON over HTTPS, OpenAPI contract, `/v1` versioning, idempotency-key header on issue/send | Mobile app updates lag; keep the API backward compatible. |
| API <-> Worker | **Only through the database** (outbox/jobs rows), never direct calls | Keeps both processes independently deployable/restartable. |
| documents <-> numbering/snapshot/calc | In-process, same transaction | Do not split. |
| documents -> efactura | Outbox event `document.issued`; efactura reads the snapshot | efactura never mutates the document, only its transport state. |
| efactura/inbound -> expenses | Domain event/table link | Received invoice may spawn an expense draft; no hard dependency in v1. |
| payments -> documents | Allocation rows; paid status derived | Documents module exposes balance, does not store "paid". |
| scheduler -> everything | Enqueues jobs only | No business logic inside cron callbacks. |
| reports -> all | Read-only queries | Reports never write; exports (Saga, WinMentor, ...) are report-style adapters. |

## Suggested Build Order (dependencies)

```
Foundation ──► Master data ──► Document engine (+numbering, calc, snapshot)
(db, auth,       (company, VAT      │
 company ctx,     periods, clients, ├──► PDF ──► Email ──────────────┐
 jobs, storage,   catalog)          │                                 ▼
 API contract)                      └──► e-Factura XML ──► Submit/Poll ──► Inbound sync
                                              ▲
 ANAF dev-app registration + OAuth bootstrap ─┘  (start EARLY, in parallel; external lead time)

Later, each depends on the foundation + documents:
  Payments/receipts ──► Reminders ──► Recurring ──► Reports/registers ──► Exports
  Inbound sync ──► Expenses ──► OCR          FX/BNR ──► multi-currency docs
```

Concrete ordering and why:

1. **Foundation (db + migrations with `company_id`, auth + CompanyContext, job runner/outbox, storage port, OpenAPI contract, clock/holiday calendar).** Everything depends on the transaction + outbox seams, and the tenancy seam is cheapest here.
2. **Master data (company profile, effective-dated VAT status and rates, clients, catalog, series config).** Documents cannot be issued without them. Starts the ANAF developer-app registration in parallel because it is the longest external lead-time item.
3. **Document engine (drafts, calc, numbering, snapshot, lifecycle, audit) for invoices.** This is the heart and the riskiest correctness area; ship with golden-file tests. Proforma and storno are variants added right after on the same engine; receipts follow with payments.
4. **PDF + email** via outbox. Delivers a usable SmartBill-replacement for non-e-Factura needs and exercises the job pipeline end-to-end before ANAF complexity arrives.
5. **e-Factura: XML builder first (pure, testable against ANAF validation), then ANAF OAuth bootstrap + token manager, then upload/status/artifact storage, then inbound sync.** Splitting XML from transport lets XML correctness be proven before any live submission.
6. **Mobile app:** begin a thin vertical slice (login, list, create draft, issue, view PDF) as soon as the document API is stable (end of step 3); do not wait for e-Factura. It consumes the contract, so web later is mostly UI.
7. **Payments and receipts** (needed for collections, overdue, reminders, registers), then **scheduler features** (reminders, recurring), **FX/multi-currency**, **templates/branding**, **expenses (inbound-sync-fed first, OCR second)**, **reports and dashboards**, **exports**, and finally SAF-T/D406 as a separate subsystem.

## Sources

- ANAF official: e-Factura web service URLs - https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/url_eFactura.html (MEDIUM-HIGH; official, but lists only endpoints, not params/limits)
- ANAF official: OAuth-protected services overview - https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_oauth.html (HIGH for host names and certificate requirement; no token/limit details)
- anafpy e-Factura API reference (unofficial, compiled from ANAF PDFs/swagger; states live checks in 2026) - https://anafpy.readthedocs.io/en/latest/anaf-reference/efactura/api/ (MEDIUM: endpoints, states, rate limits, 60-day retention, indexing lag)
- anafpy OAuth reference (unofficial) - https://anafpy.readthedocs.io/en/latest/anaf-reference/oauth/authentication/ (MEDIUM: authorize/token URLs, 90-day access / 365-day refresh, rotation, 60 s code exchange, https redirect)
- ANAF guide to invoice codes v2.9 - https://static.anaf.ro/static/10/Anaf/Informatii_R/Ghid%20cod%20facturi_final%20v2.9.pdf (primary; storno code treatment unresolved in search results, LOW-MEDIUM)
- ANAF RO e-Factura guide - https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Ghid_RO_eFactura.pdf (not read in full)
- OUG 89/2025 - https://static.anaf.ro/static/10/Anaf/legislatie/OUG_89_2025.pdf (not read in full; 5-working-day transmission term reported by secondary sources, MEDIUM)
- BNR exchange-rate XML info - https://bnr.ro/apage.aspx?pid=7512 (feed layout per secondary summary, MEDIUM)
- VAT rate/threshold changes (Law 141/2025; 395,000 lei ceiling) - EY https://globaltaxnews.ey.com/news/2025-1622 , PwC https://www.pwc.ro/en/tax-legal/alerts/law-no--141-2025-on-some-fiscal-budgetary-measures.html , DLA Piper (MEDIUM)
- Pattern sources: transactional outbox, gapless-counter-row, ports-and-adapters, effective-dated reference data are established industry patterns (HIGH as patterns; applied here by judgment, not from a single cited source)

---
*Architecture research for: Romanian invoicing / e-Factura application*
*Researched: 2026-12-14*
