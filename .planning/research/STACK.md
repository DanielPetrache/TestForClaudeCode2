# Stack Research

**Domain:** Romanian invoicing / admin app (SmartBill alternative) with RO e-Factura (ANAF SPV) integration, native mobile client + backend API
**Researched:** 2026-12-14
**Confidence:** MEDIUM-HIGH (versions HIGH: read from npm registry and Expo's bundled-version manifest on research day. ANAF API behavior MEDIUM: official ANAF pages are thin, so details are cross-checked against community references. Hosting prices LOW: volatile.)

## Executive Recommendation

One language end to end: **TypeScript**. An **Expo (React Native) mobile app** talks to a **Fastify + PostgreSQL backend** on a single cheap VPS. Zod schemas live in a shared workspace package, so the same validation rules guard the API and the mobile forms. All fiscal logic (numbering, VAT math, UBL XML, ANAF OAuth, BNR rates, PDF, email, OCR proxy) lives **on the server**. The mobile app is a thin client that never talks to ANAF directly.

Three facts shape the roadmap more than any library choice:

1. **ANAF authorization needs a desktop browser and a qualified-certificate USB token, once.** After that, refresh tokens keep the backend authenticated without the certificate. The OAuth callback must be an **HTTPS URL on the backend**. The mobile app cannot do this step. A tiny server-rendered "Connect ANAF" page is enough; a full web client is not required for v1.
2. **Pin to Expo SDK 58's versions, not npm `latest`.** `npm latest` for `react-native` (0.89.0) and `typescript` (7.0.2) are both **ahead of what SDK 58 supports** (RN 0.88.2, TS ~6.0.3).
3. **Money and VAT math must use decimals, never JS floats.** EN16931/CIUS-RO validation checks totals to the cent, and ANAF rejects arithmetic mismatches.

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Node.js | 24 LTS (24.24.x) | Backend runtime | Active LTS; satisfies Expo CLI (>=22.13 / >=24.3 / 26), pg-boss (>=22.12), xmlbuilder2 (>=22). Node 26 is also LTS now, but 24 has the widest native-module prebuild coverage. | MEDIUM |
| TypeScript | **~6.0.3** (NOT 7.x) | Language, all packages | Expo SDK 58's template pins `~6.0.3`. `typescript-eslint` 8.76.0 declares peer `typescript >=4.8.4 <6.1.0`. npm `latest` is 7.0.2, which breaks that peer range. | HIGH |
| Expo SDK | **58** (`expo ~58.1.3`) | Mobile app framework + build tooling | Released 2026-10-15. Bundles React Native **0.88.2**, React **19.3.0**. New Architecture is mandatory (RN >= 0.82). Best DX for a solo dev; EAS or local builds; same codebase can later target web via `react-native-web ~0.21.4`. | HIGH |
| React Native | **0.88.2** (as pinned by SDK 58) | Native UI runtime | Let `npx expo install` choose it. Do not install `react-native@latest` (0.89.0). | HIGH |
| Expo Router | `~58.1.0` | Mobile navigation | File-based routing is the SDK 58 default. Also gives a web target later. | HIGH |
| Fastify | 5.12.9 | HTTP API server | Fast, schema-first, small footprint for a 1-2 GB VPS, mature plugin set (`@fastify/*`). Far less ceremony than NestJS for a solo developer. | HIGH |
| Zod | 4.6.7 | Validation and shared contracts | Single source of truth for request/response/form validation. `fastify-type-provider-zod` 7.0.0 requires `zod >=4.1.5`. | HIGH |
| fastify-type-provider-zod | 7.0.0 | Zod to Fastify types and OpenAPI | Typed routes, with OpenAPI generated through `@fastify/swagger` 9.10.0. The OpenAPI doc is a free by-product for a future web client or SaaS. | HIGH |
| PostgreSQL | 17 or 18 (use the current official `postgres` Docker image) | System of record | Fiscal data needs transactions, constraints, and `NUMERIC`. Gap-free invoice numbering needs row locking, which Postgres does well. Also hosts the job queue (below), so no Redis is needed. | MEDIUM (exact major not verified) |
| Drizzle ORM | **0.45.4** (stable) + drizzle-kit 0.31.11 | Typed SQL and migrations | SQL-close, no codegen step, good `numeric` handling. **Do not adopt the 1.0 RC line** (`1.0.0-rc.6`) for a legal-record store. | HIGH (versions) / MEDIUM (choice) |
| `pg` (node-postgres) | 8.23.1 | Postgres driver | Boring and reliable; Drizzle supports it first-class. | HIGH |
| decimal.js | 10.6.0 | Money, VAT, FX arithmetic | Arbitrary-precision decimals with explicit rounding modes. Store as `NUMERIC` and carry as strings across the API. | HIGH |
| pg-boss | 12.42.0 | Background jobs and cron | Queue and scheduler on Postgres. Covers: ANAF status polling, token refresh, BNR daily fetch, recurring invoices, payment reminders, email retries. No Redis cost. Requires Node >= 22.12. | HIGH (version) / MEDIUM (fit) |

### e-Factura / Fiscal Integration (the domain-critical layer)

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| **Own UBL 2.1 / CIUS-RO builder** on `xmlbuilder2` | xmlbuilder2 5.1.1 (MIT, Node >=22) | Generate invoice and credit-note XML | The XML is a **legal artifact**. Build a thin typed mapper (internal invoice model to UBL) that you fully control and test, rather than depending on a single-maintainer 0.x/1.x SDK. | MEDIUM |
| fast-xml-parser | 5.12.1 | Parse ANAF responses (status XML, received invoices) | Handles ANAF's `<header>` status XML and the UBL of **received** invoices. | HIGH (version) |
| Native `fetch` (Node 24, undici) | built in | ANAF, BNR, ANAF public-lookup HTTP calls | No `axios`/`got` needed. Wrap in a small client with timeouts, retry, and "HTTP 200 with error payload" detection. | HIGH |
| `node:crypto` AES-256-GCM | built in | Encrypt ANAF tokens and client secret at rest | Refresh tokens are long-lived, high-value credentials. Key from environment/secret store, never in the DB. | HIGH |
| xmllint-wasm | 5.3.0 (MIT) | Offline XSD validation (tests/CI, optional pre-flight) | Catches schema errors before spending an ANAF call. Does **not** replace Schematron (CIUS-RO business rules). | MEDIUM |
| ANAF public `validare` endpoint | n/a | Authoritative pre-flight validation | `POST https://webservicesp.anaf.ro/prod/FCTEL/rest/validare/{FACT1\|FCN}`, public, no auth, prod-only. Free full rule check without sending. See the integration notes below for WAF caveats. | MEDIUM |
| ANAF e-Factura REST (OAuth) | n/a | Send / status / list / download | Base `https://api.anaf.ro/{prod\|test}/FCTEL/rest/`: `upload`, `uploadb2c`, `stareMesaj`, `listaMesajePaginatieFactura`, `descarcare`. Test environment exists. | MEDIUM-HIGH |
| ANAF OAuth2 | n/a | Authorization | `https://logincert.anaf.ro/anaf-oauth2/v1/authorize` and `/token`; Basic client auth; `token_content_type=jwt`; HTTPS callback must match the registered URL exactly. | MEDIUM |

**ANAF integration notes that drive design (all MEDIUM unless stated):**

- Official ANAF endpoint list verified at `static.anaf.ro/.../url_eFactura.html` (HIGH for the four endpoints on the legacy certificate-per-call host `webserviceapl.anaf.ro`). The OAuth host `api.anaf.ro` and the operation details come from the community reference at anafpy.readthedocs.io, which says it was probed live in 2026. **Do not use the certificate-per-call host**; use OAuth.
- **Token lifetimes conflict between sources.** Community docs and integrators say access token ~90 days and refresh token ~365 days with **rotation**: persist both tokens on every refresh. The `anaf-ts-sdk` README says access tokens last 1 hour. Design for the worst case: refresh proactively on a schedule, persist atomically, alert on failure. **Verify against ANAF's official OAuth registration PDF before the e-Factura phase.**
- Refresh requires no certificate. If the refresh token lapses or rotation is lost, the user must redo the desktop-browser + USB-token authorization. Build a visible "connection health" status and an expiry warning.
- API limits: about 1000 requests/min global; `stareMesaj` about 100 queries per message per day; `descarcare` about 10 downloads per message per day. Poll with backoff, never in a tight loop.
- ANAF can return **HTTP 200 with an error payload** on list/download endpoints. Treat the body as the source of truth.
- Downloads of processed messages **expire after ~60 days**. Archive the returned ZIP (invoice plus ANAF signature XML) in your own storage immediately on first success.
- B2C invoices use `uploadb2c` (mandatory since 2025-03-31 per the community reference).
- Deadline: since 2026-01-01, invoices must be transmitted within **5 working days** (OUG 89/2025). PFA/II/liberal professions must use e-Factura in B2B and B2C regardless of VAT status (multiple secondary sources agree; confirm with an accountant).
- CIUS-RO identifier and rules: secondary sources point to `urn:efactura.mfinante.ro:CIUS-RO:1.0.1` and Schematron `ro16931-ubl 1.0.9`. I found no official 2026 change notice; **pin the version from the Ministry of Finance technical page** (mfinante.gov.ro, e-Factura "informatii tehnice") at the start of the e-Factura phase. My fetch of that page failed (connection reset), so this was not verified.
- Rendering: ANAF also offers a public `transformare` endpoint that returns a PDF from valid XML. Use it only as a **fallback or cross-check**; the customer-facing PDF should come from your own renderer, so branding and fields stay under your control.

### Mobile App

| Library | Version | Purpose | When to Use | Confidence |
|---------|---------|---------|-------------|------------|
| `expo-dev-client` + dev builds | SDK 58-matched | Run native modules | Use instead of Expo Go from the first native module onward. | HIGH |
| @tanstack/react-query | 5.108.7 | Server state, caching, retries | All API reads and writes. App is **online-first**; no offline-sync engine in v1 (single user, invoices need server-side numbering anyway). | HIGH |
| zustand | 5.1.0 | Small client state (UI, session) | Only for non-server state. | MEDIUM |
| react-hook-form | 7.93.0 | Forms (invoice editor, clients) | Use `@hookform/resolvers` with the shared Zod schemas (install the release that supports Zod 4). | HIGH (version) |
| expo-secure-store | `~58.0.4` | Store the API refresh token | Keychain/Keystore-backed. | HIGH |
| expo-local-authentication | `~58.0.3` | Biometric unlock | App-lock for a financial app. | HIGH |
| expo-file-system + expo-sharing | `~58.0.18` / `~58.0.24` | Download PDFs, share/save | Share invoice PDF via the OS share sheet. Note SDK 58: `File.write()` is now async. | HIGH |
| expo-print | `~58.0.9` | Optional local print | Only if on-device printing is wanted. | MEDIUM |
| expo-camera / expo-image-picker | `~58.0.15` / `~58.0.10` | Receipt capture (later phase) | Image picker for gallery plus camera; camera for a custom capture flow. | HIGH |
| expo-image-manipulator | `~58.0.16` | Resize/compress receipt photos | Downscale before upload to cut OCR cost and bandwidth. | HIGH |
| expo-localization + i18next + react-i18next | `~58.0.5` / 27.2.12 / 18.0.3 | Romanian-first UI, multi-language later | Introduce i18n keys from day one even though only `ro` ships. | MEDIUM |
| expo-notifications | `~58.1.11` | Optional push (reminders to the user) | Only if on-device alerts are wanted; client dunning goes by email from the backend. | MEDIUM |
| react-native-gifted-charts | 1.4.83 | Dashboards (later phase) | Simple SVG bar/line charts. Skia-based `victory-native` 44.0.0 is heavier; revisit when the reports phase is planned. | LOW |
| date-fns | 4.4.0 | Date math (Europe/Bucharest) | Due dates, working-day deadlines. Avoid moment. | HIGH (version) |

### Backend Supporting Libraries

| Library | Version | Purpose | When to Use | Confidence |
|---------|---------|---------|-------------|------------|
| @fastify/swagger | 9.10.0 | OpenAPI generation | From the first route. | HIGH |
| @fastify/cors / helmet / rate-limit / sensible | 11.4.3 / 13.2.1 / 11.3.0 / 6.0.8 | Hardening | Rate-limit auth routes in particular. | HIGH (versions) |
| @fastify/multipart | 10.1.10 | Receipt image upload | OCR phase. | HIGH (version) |
| jose | 6.3.1 | JWT signing/verification | Short-lived access JWT for the mobile app. | HIGH (version) |
| @node-rs/argon2 | 2.2.2 | Password hashing | Single-user login now. Prebuilt binaries ease Docker builds. | MEDIUM |
| pdfmake | 0.3.16 (Node >= 20.19) | Invoice, proforma, receipt PDFs | Declarative layout, real selectable text, no headless browser, small RAM footprint. Embed **Noto Sans or Roboto TTFs** and verify the comma-below glyphs U+0218-U+021B (ș/ț). Font choice matters more than library choice. | MEDIUM |
| Resend SDK | 6.44.0 | Transactional email with PDF attachment | Free tier: 100/day, 3000/month (enough for one PFA). Needs a sending domain with SPF/DKIM/DMARC. | MEDIUM-HIGH |
| nodemailer | 10.6.7 | SMTP fallback transport | Behind a small `MailPort` interface so you can switch to any SMTP relay. | HIGH (version) |
| @anthropic-ai/sdk | 1.20.0 | Receipt OCR + structured extraction (later phase) | See the OCR section below. | MEDIUM |
| pino (+ pino-pretty) | 10.4.0 / 13.2.0 | Structured logging | Fastify's built-in logger. Redact tokens and CUI where needed. | HIGH |
| @sentry/node, @sentry/react-native | 11.27.0 / 8.39.0 | Error tracking (optional) | Free tier is enough for one user. | MEDIUM |
| @aws-sdk/client-s3 | 3.1189.0 | Off-site backups / PDF+XML archive | Only if archiving to S3-compatible object storage (Backblaze B2, R2, Hetzner Object Storage). | MEDIUM |

### Exchange Rates (BNR)

| Item | Detail | Confidence |
|------|--------|------------|
| Feed | `https://www.bnr.ro/nbrfxrates.xml` (daily, published shortly after 13:00 on banking days). Schema at `.../xsd/nbrfxrates.xsd`. | HIGH (URL via BNR page + search) |
| Other feeds | A last-10-days file and per-year archive files exist (sizes about 14 KB and about 350 KB per a community client). **Exact filenames not verified**; check the BNR "Curs XML" page. | LOW |
| Client | Native `fetch` + `fast-xml-parser`, run daily by a pg-boss cron job at ~13:15 Europe/Bucharest, with retry. | HIGH |
| Gotchas | Some currencies are quoted per **100 units** (`multiplier` attribute, e.g. HUF). No rate on weekends/holidays: use the latest set **published on or before** the requested date and store that actual date. BNR is moving to **HTTPS only**. Hostname discrepancy seen (`www.bnr.ro` vs `curs.bnr.ro`): confirm before hard-coding. BNR asks automated clients to cache locally, so persist rates in an `exchange_rates` table and never call BNR per invoice. | MEDIUM |

### Receipt OCR (later phase)

**Recommendation: send a downscaled photo to the backend and extract with a vision LLM using structured output.** Do not run a classic OCR engine and parse text by hand.

| Choice | Detail | Confidence |
|--------|--------|------------|
| Model | **Claude Haiku 5.5** (`claude-haiku-5-5`): the cheapest current Claude model, **$0.10 in / $0.50 out per MTok** (prompts up to 100K tokens). Pricing comes from the bundled Anthropic API reference cached 2026-11-03. A receipt photo is on the order of a thousand input tokens, so cost is a small fraction of a cent per receipt. | MEDIUM |
| Structured output | `output_config: { format: { ... } }` with a JSON schema (the old `output_format` parameter is deprecated). Validate the result with the shared Zod schema. Default `max_tokens` guidance for short outputs applies. | HIGH |
| Caveats | The model table does not explicitly state image input for Haiku 5.5; **confirm with the Models API `capabilities` field** before building. Haiku 5.5 has no server-side refusal fallback: handle `stop_reason: "refusal"` and fall back to manual entry. Thinking cannot be fully disabled on some models; set `effort` low for extraction. | MEDIUM |
| UX rule | Extraction only **pre-fills** the expense form (supplier CUI, date, totals, VAT lines). The user always confirms. Wrong OCR must never silently create accounting data. | HIGH (design rule) |
| Free/on-device alternative | `@react-native-ml-kit/text-recognition` 2.0.0 gives free offline text but unstructured, so a parser is still required. Use it only if sending receipt images to a third party is unacceptable. | MEDIUM |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| pnpm workspaces monorepo | `apps/mobile`, `apps/api`, `packages/contracts` (Zod), `packages/fiscal` (VAT math, UBL mapping, numbering rules) | Keep fiscal logic in a pure, heavily unit-tested package with no I/O. Metro in a monorepo needs `watchFolders`/`resolver` config (Expo SDK 5x auto-detects pnpm workspaces; verify when scaffolding). |
| vitest 5.1.2 | Tests for `fiscal`, `contracts`, `api` | Golden-file tests: invoice model to expected XML, validated against ANAF's `validare` endpoint. |
| jest-expo | Mobile component tests | Version not verified; use the one `expo install` suggests. |
| tsx 4.23.16 | Run TS scripts / dev server | |
| eslint 10.17.0 + typescript-eslint 8.76.0 | Lint | **Pin TypeScript to ~6.0.x** or peer ranges break. Check that `eslint-config-expo` supports ESLint 10 when scaffolding; fall back to ESLint 9 if not. |
| Docker Compose + Caddy | Deploy: `caddy` (automatic HTTPS), `api`, `postgres` | HTTPS is mandatory for the ANAF callback. |
| EAS Build (or local builds) | Produce installable binaries | Free-tier build quota is limited (not verified); local builds are the fallback. iOS distribution needs an Apple Developer account (about $99/yr) for TestFlight or device installs; Android can sideload an APK or use a $25 one-time Play account. Verify before committing to a platform. |

## Infrastructure (cost-sensitive)

| Item | Recommendation | Why | Confidence |
|------|----------------|-----|------------|
| Hosting | **One small VPS (2 vCPU / 2-4 GB), Docker Compose** running Caddy + API + Postgres | Cheapest legal-grade setup; one box serves mobile API, the ANAF callback, jobs, and a future web client. Expect roughly EUR 4-7 per month. | LOW (prices) |
| Provider note | Hetzner raised prices on 2026-04-01 and again from 2026-06-15; CX22 was replaced by CX23; one blog reported cost-optimized plan creation disabled in Sep-Oct 2026. **Check live availability and price before choosing.** Comparable alternatives: Contabo, OVH, other EU VPS. | | LOW |
| Database | Self-hosted Postgres in Docker on the same box | A managed DB costs more than the whole VPS. | MEDIUM |
| Backups | Nightly `pg_dump` plus archived XML/ZIP/PDF files, encrypted and shipped off-site (S3-compatible bucket via `restic` or `rclone`). **Test a restore.** | Invoices are legal records with multi-year retention; a lost disk is a compliance problem, not just an outage. | HIGH (need) |
| Secrets | `.env` on the host with strict permissions, or Docker secrets; the token-encryption key is stored separately from DB backups | | MEDIUM |
| TLS / domain | A domain you control (needed for HTTPS callback, email SPF/DKIM, and API host) | | HIGH |

## Installation

```bash
# Monorepo bootstrap
pnpm init   # then create pnpm-workspace.yaml: apps/*, packages/*

# Mobile: let Expo pick compatible versions (do NOT pin react-native yourself)
npx create-expo-app@latest apps/mobile        # confirm it scaffolds SDK 58
cd apps/mobile
npx expo install expo-router expo-secure-store expo-local-authentication \
  expo-file-system expo-sharing expo-localization expo-dev-client
npm install @tanstack/react-query zustand react-hook-form i18next react-i18next date-fns
# later phases
npx expo install expo-camera expo-image-picker expo-image-manipulator expo-notifications

# Backend (apps/api)
pnpm add fastify fastify-type-provider-zod @fastify/swagger @fastify/cors @fastify/helmet \
  @fastify/rate-limit @fastify/sensible zod drizzle-orm pg pg-boss decimal.js \
  xmlbuilder2 fast-xml-parser pdfmake jose @node-rs/argon2 resend nodemailer pino
pnpm add -D drizzle-kit tsx vitest typescript@~6.0.3 @types/node xmllint-wasm
# later: @fastify/multipart @anthropic-ai/sdk

# Lint (pin TypeScript first)
pnpm add -D eslint typescript-eslint
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Expo / React Native | Flutter | If the author prefers Dart. The cost is that Zod contracts and fiscal packages can no longer be shared with the mobile app. |
| Fastify 5 | Hono 5.0.3 | Equivalent size; choose if you want edge/serverless portability. Fastify has the deeper plugin set for a long-running server with cron jobs. |
| Fastify 5 | NestJS 12.6.3 | If a team will join or you want enforced module structure. Heavy for one developer. |
| Drizzle 0.45 | Kysely 0.29.9 | If you prefer a pure query builder with no schema DSL. Both are fine. |
| pg-boss | BullMQ 6.7.14 (+Redis) | Only if job volume grows past what Postgres can handle (not for one PFA). |
| pdfmake | @react-pdf/renderer 4.9.2 | If you want JSX templates and a React mental model for invoice layout; also fine with embedded fonts. |
| pdfmake | Playwright 1.66.0 / Puppeteer 26.1.0 (HTML to PDF) | Pixel-perfect arbitrary HTML/CSS. Costs a Chromium process (hundreds of MB RAM) on a small VPS; only worth it if designs become very complex. |
| Own UBL builder | `anaf-ts-sdk` 1.1.0 (MIT, last updated 2026-04) or `anaf-js` 0.8.0 (MIT, updated 2026-12-10) | Use as **reference implementations and test oracles**. Both are small, single-maintainer projects. Adopt as a dependency only after reading and testing the code you ship. |
| Own UBL builder | `@e-invoice-eu/core` 3.4.4 (WTFPL) | Generic EN16931 UBL generator, not Romania-specific. Useful as a cross-check; CIUS-RO specifics are still yours to add. |
| Resend | Brevo SMTP / own-domain SMTP via nodemailer | If you want zero third-party API dependency, or you need more than 100 emails/day. (Brevo free limits not verified.) |
| Vision LLM OCR | On-device ML Kit OCR | If receipts must not leave the device. |
| Self-written auth | better-auth 1.7.30 | If it becomes multi-user SaaS. Migration cost from a single-user JWT setup is small. |
| Single-VPS Postgres | Managed Postgres (Neon, Supabase free tiers) | If you do not want to run backups yourself. Free tiers have pausing/limits; confirm they suit a legal archive. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `typescript@latest` (7.0.2) | Breaks `typescript-eslint` peer (<6.1.0); not Expo SDK 58's tested version | `typescript@~6.0.3` |
| `react-native@latest` (0.89.0) | Not SDK 58's RN (0.88.2); native modules built for 0.88 | `npx expo install` pins |
| Expo Go for development | Cannot load custom native modules; SDK 58 also changes iOS lifecycle and enables R8 minification by default on Android release builds | `expo-dev-client` development builds |
| Drizzle `1.0.0-rc.x` | Release candidate for a legal-records schema | `drizzle-orm@0.45.4` |
| ANAF certificate-per-call host (`webserviceapl.anaf.ro`) for the main flow | Needs the certificate on every call, which a server cannot do unattended | OAuth via `api.anaf.ro` |
| JS `number` for money/VAT | Rounding drift breaks EN16931 total checks | `decimal.js` + Postgres `NUMERIC` |
| Redis / BullMQ (initially) | Extra service, extra cost, extra backup surface | pg-boss on Postgres |
| Tesseract.js 7.0.0 for receipts | Weak on photographed receipts and Romanian diacritics; still needs a parser | Vision LLM with structured output; ML Kit if offline is required |
| Headless-Chromium PDF in production on a tiny VPS | Memory spikes, font loading failures, ops burden | pdfmake |
| `axios` / `got` | Unneeded dependency; Node 24 `fetch` suffices | native `fetch` |
| NativeWind (v4.2.7 stable, v5 only at RC) | Styling-toolchain churn on a brand-new RN/Expo SDK; low payoff for ~15 screens | `StyleSheet` + a small design-token module (revisit when v5 is stable) |
| Python `anafpy` and similar non-JS ANAF clients | Different language and runtime; no sharing with the monorepo | Use as documentation of ANAF behavior only |
| Multi-tenant machinery (RLS, per-tenant schemas, subscriptions) | Out of scope until the product decision | Keep a `company_id` column on business tables from day one (cheap), single company in code |

## Stack Patterns by Variant

**If the user becomes a VAT payer (or already needs both modes):**
- Model VAT per line from day one: `vat_category` (standard / zero / exempt / reverse charge / outside scope) and `vat_rate`; compute totals per category on the server with `decimal.js`.
- Because the XML must declare VAT category and exemption reasons correctly, **research the exact CIUS-RO mapping for a non-VAT-registered supplier** (supplier VAT ID absent vs present, category code used, exemption reason) at the start of the invoicing phase. I did not verify this and have LOW confidence in any specific code.

**If it becomes a SaaS product:**
- ANAF OAuth then needs one authorization per customer company (each with its own certificate), with per-company token storage. Research the ANAF app-registration model for multi-company providers before committing (not researched).
- Add `better-auth`, move to managed Postgres plus object storage, and adopt row-level security.

**If a web client is added:**
- Reuse the Zod contracts and OpenAPI doc. Either Expo web (`react-native-web ~0.21.4`) for the same codebase, or a separate Vite React app if a desktop-first admin UI is preferred. The ANAF "Connect" page is the first web surface to build.

**If receipts must stay private:**
- Replace the LLM call with on-device ML Kit plus a rule-based parser, and accept a lower extraction rate.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| expo ~58.1.3 | react-native 0.88.2, react 19.3.0, expo-router ~58.1.0 | From Expo's `bundledNativeModules.json` (sdk-58 branch). Use `npx expo install --check` after every dependency change. |
| expo SDK 58 | Node >= 22.13 (22.x), >= 24.3 (24.x), or 26+ | Odd Node majors unsupported. |
| expo template | typescript ~6.0.3, @types/react ~19.3.0 | Matches `expo-template-default@sdk-58`. |
| typescript-eslint 8.76.0 | typescript >=4.8.4 <6.1.0, eslint ^8.57 / ^9 / ^10 | Reason to hold TS at 6.0.x. |
| fastify-type-provider-zod 7.0.0 | fastify ^5.5.0, zod >=4.1.5, @fastify/swagger >=9.5.1 | |
| drizzle-zod 0.8.3 | zod ^3.25 or ^4, drizzle-orm >=0.36 | Optional bridge for row-to-schema derivation. |
| pg-boss 12.42.0 | Node >= 22.12 | |
| xmlbuilder2 5.1.1 | Node >= 22 | |
| pdfmake 0.3.16 | Node >= 20.19 | The 0.3 line changed the Node usage API versus 0.2; follow the 0.3 docs, not older tutorials. |
| @tanstack/react-query 5.108.7 | react ^18 or ^19 | |

## Gaps and Items to Verify at Phase Start

- **ANAF OAuth official facts:** token lifetimes (1 hour vs 90/365 days conflict), exact app-registration steps, and callback rules. Obtain ANAF's official registration PDF ("Oauth_procedura_inregistrare_aplicatii_portal_ANAF") before the e-Factura phase.
- **CIUS-RO and Schematron current versions** and any 2026 changes (Ministry of Finance technical page was unreachable during research).
- **UBL mapping for a non-VAT-registered PFA** and later VAT registration (categories, exemption reasons, identifiers).
- **Haiku 5.5 vision support** (Models API capabilities check) and a small accuracy test on real Romanian receipts.
- **Pdfmake font coverage test** for ș/ț/ă/â/î and PDF text extraction.
- **BNR archive feed filenames** and the exact production hostname (www.bnr.ro vs curs.bnr.ro).
- **ANAF public company-lookup API** (CUI to name/address/VAT status) for client onboarding. The anaf-ts-sdk README confirms it exists and is public; endpoint and limits not verified.
- **Accounting export formats** (Saga, WinMentor, Nexus) and **D406 SAF-T**: not researched here; they need dedicated research in their own phases.
- **Hosting price/availability and EAS/Apple/Google distribution costs**: volatile; re-check at deployment time.
- **Legal retention periods** for invoices and the ANAF-signed responses: confirm with an accountant; design archive storage as append-only regardless.

## Sources

- npm registry, queried 2026-12-14 (`npm view`) for all version numbers above, including dist-tags for `expo`, `fastify`, `hono`, `typescript`, `drizzle-orm`, `zod`, `nativewind`. HIGH.
- Expo SDK 58 changelog, https://expo.dev/changelog/sdk-58: RN 0.88, release 2026-10-15, Node requirements, breaking changes. HIGH.
- Expo `bundledNativeModules.json` (sdk-58 branch), https://raw.githubusercontent.com/expo/expo/sdk-58/packages/expo/bundledNativeModules.json: react 19.3.0, react-native 0.88.2, module version ranges. HIGH.
- `npm view expo-template-default@sdk-58` for TypeScript ~6.0.3 pin; `npm view typescript-eslint` peer range. HIGH.
- Expo New Architecture guide, https://docs.expo.dev/guides/new-architecture: mandatory since RN 0.82. MEDIUM (search snippet).
- ANAF official e-Factura endpoint page, https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/url_eFactura.html: upload / stareMesaj / listaMesajeFactura / descarcare (legacy certificate host). HIGH for the paths; the page lacks methods and parameters.
- ANAF OAuth overview, https://static.anaf.ro/static/10/Anaf/Informatii_R/Servicii_web/servicii_oauth.html: IdP `logincert.anaf.ro`, API `api.anaf.ro`, qualified certificate required. HIGH but thin.
- anafpy e-Factura reference, https://anafpy.readthedocs.io/en/latest/anaf-reference/efactura/api/ : endpoints, limits, gotchas (community, says live-probed 2026). MEDIUM.
- anafpy OAuth reference, https://anafpy.readthedocs.io/en/latest/anaf-reference/oauth/authentication/: flow, token lifetimes 90/365 days, rotation, headless caveats. MEDIUM (community, marked draft).
- ecosio ANAF connection guide, https://connect.ecosio.com/docs/romania-anaf: app registration steps. MEDIUM.
- anaf-ts-sdk README, https://unpkg.com/anaf-ts-sdk@1.1.0/README.md: SDK scope, "1 hour" token claim (conflicts), USB token requirement. MEDIUM.
- BNR XML feed page, https://bnr.ro/apage.aspx?pid=7512 and https://anafpy.readthedocs.io/en/latest/library/bnr/: feed URL, publication time, multipliers, HTTPS move. MEDIUM-HIGH.
- Deadline/obligation summaries (OUG 89/2025, 5 working days, PFA scope): https://contapp.ro/blog/e-factura/, https://newsweek.ro/economie/termen-ro-efactura-5-zile-lucratoare, https://startupcafe.ro/. MEDIUM (secondary press).
- CIUS-RO 1.0.1 / ro16931-ubl 1.0.9: https://demoanaf.ro/en/efactura/validare, https://www.ediconnect.ro/en/e-invoice/ubl-xml-e-invoice. LOW-MEDIUM (third-party validators; official source not reached).
- Claude API reference (bundled skill, cached 2026-11-03): `claude-haiku-5-5` pricing $0.10 / $0.50 per MTok, structured outputs via `output_config.format`. MEDIUM-HIGH.
- Resend pricing/limits, https://resend.com/docs/knowledge-base/what-is-resend-pricing: free 100/day, 3000/month. MEDIUM-HIGH.
- Hetzner price adjustment, https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/ and third-party posts: price and availability uncertain. LOW.
- Node.js release table, https://nodejs.org/en/about/previous-releases: v24.24.0 and v26.15.0 both LTS. HIGH.
- PDF library comparison (dev.to / nutrient.io search results): no source tested Romanian diacritics; the font-coverage advice is inference. LOW.

---
*Stack research for: Romanian invoicing app with RO e-Factura*
*Researched: 2026-12-14*
