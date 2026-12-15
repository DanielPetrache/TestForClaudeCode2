# Phase 1: Foundation & Master Data - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-12-15
**Phase:** 1-Foundation & Master Data
**Areas discussed:** CUI autofill from ANAF, Series & SmartBill seeding, Owner login & deploy skeleton

---

## CUI autofill from ANAF
- Fields: name + address + VAT status (chosen) / name + address only / you decide
- Re-lookup on edit: show diff and confirm (chosen) / overwrite / create-only
- ANAF down: manual fill with warning (chosen) / block saving
- No CUI: client types RO company / individual / foreign (chosen) / RO companies only

## Series & SmartBill seeding
- Series: invoices + separate proformas (chosen) / single / multiple invoice series
- Seed: last issued number (chosen) / next number
- Format: prefix + continuous, no yearly reset (chosen) / with year + reset / configurable
- History: user chose "import history (v2+)" => deferred, counter only in v1

## Owner login & deploy skeleton
- Owner account: CLI/env seed (chosen) / signup endpoint locked after first user
- Sessions: access 15 min, refresh 30 days rotating (chosen) / 1h + 90d / you decide
- Deploy: local Docker Compose + skeleton (chosen) / full VPS now
- Backup: script + local restore test (chosen) / full off-site / defer

## Claude's Discretion
- VAT status periods and services catalog (user chose to write context without discussing them).

## Deferred Ideas
- SmartBill history import (v2+); optional yearly reset per series.
