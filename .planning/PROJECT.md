# BusinessHelper — Invoicing & Admin App for a Romanian PFA (SmartBill alternative)

## What This Is

A mobile-first (native app) invoicing and business-administration application for a Romanian PFA that sells services only. It started as a personal tool to replace a paid SmartBill subscription, covering invoicing, RO e-Factura (ANAF SPV), expenses and financial reporting. It may become a product for other users later; the user has not decided yet.

## Core Value

Issue legally valid fiscal invoices and send/receive them through RO e-Factura (SPV) reliably, so the user no longer needs to pay for SmartBill.

## Business Context

- **Customer**: The user's own PFA (single company, single user initially)
- **Revenue model**: None for now (cost-saving tool). SaaS is a possible future direction, undecided
- **Success metric**: The user stops paying for SmartBill and issues all invoices from this app
- **Strategy notes**: None

## Requirements

### Validated

(None yet — ship to validate)

### Active

v1 (first release):
- [ ] Issue, edit (while draft), storno, cancel, and email fiscal invoices
- [ ] Issue and email proformas and receipts (chitanțe)
- [ ] PDF generation of documents with correct Romanian fiscal content
- [ ] Client management and series/numbering per Romanian rules
- [ ] RO e-Factura integration: send invoices to SPV (manual and automatic) and download received invoices
- [ ] VAT support built in from the start (user is currently a non-VAT payer, may become one)
- [ ] Native mobile app, backed by a server that can also serve a web client

Later phases (in scope, not v1):
- [ ] Recurring invoicing (scheduled) and automatic payment reminders for overdue clients
- [ ] Multi-language documents and multi-currency with automatic BNR exchange rate
- [ ] Document design customization (logo, stamp, colors, extra info)
- [ ] Expense and supplier-payment recording, including photo scan (OCR) from the mobile app
- [ ] Financial and operational reports: sales, collections, overdue invoices, cash register (registru de casă), bank register
- [ ] Graphical presentation of financial data (dashboards/charts)
- [ ] Export to accounting software (Saga, WinMentor, Nexus, etc.)

Future / undecided:
- [ ] D406 SAF-T and tax declarations (SmartBill Conta style month-end closing)
- [ ] Multi-user, multi-company, subscriptions (only if it becomes a product)

### Out of Scope

- Stock management, delivery notes (avize de însoțire a mărfii), stock profitability and evolution — user sells services only, no goods
- Payroll/HR — not requested
- Being a full accounting system in v1 — export or later phase covers it

## Context

- Greenfield project, empty repository.
- Domain is Romanian fiscal compliance: invoice content rules, series/numbering, RO e-Factura (ANAF SPV, UBL/CIUS-RO XML, OAuth/certificate authentication), BNR exchange rates, SAF-T D406.
- User is a PFA in "sistem real", currently not VAT-registered, possibly VAT-registered in the future.
- Motivation to build is price: SmartBill subscription cost.
- The user's request lists features in the SmartBill style; the effective first-release priority is full invoicing plus e-Factura.

## Constraints

- **Legal compliance**: Documents and e-Factura submissions must meet ANAF/Romanian rules — invalid invoices have real fiscal consequences
- **Platform**: Native mobile app required, so a backend API is needed (not a purely local app) — web client served from the same backend
- **Scope**: Single user and single company at first — avoid multi-tenant complexity until the product decision is made
- **Language**: Primary UI and documents in Romanian; multi-language documents later
- **Cost**: Must be cheaper than SmartBill — prefer low-cost or free infrastructure and APIs

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Start as personal tool, defer SaaS decision | User is unsure whether it becomes a product | — Pending |
| v1 = full invoicing + e-Factura | User's stated must-have first features | — Pending |
| Services only: no stock/avize features | User sells services only | — Pending |
| Support VAT from the start | User may become a VAT payer | — Pending |
| Native mobile app with backend | User chose native mobile for use and OCR | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-12-14 after initialization*
