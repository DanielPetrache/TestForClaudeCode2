---
status: testing
phase: 01-foundation-master-data
source: [01-VERIFICATION.md]
started: 2026-12-18T18:00:14Z
updated: 2026-12-18T18:00:14Z
---

## Current Test

number: 1
name: Run the opt-in live ANAF smoke (ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live; sends only the public CUI 14399840)
expected: |
  Lookup returns status found with countyCode B. This proves the real ANAF v9 endpoint (https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva) still matches the request shape and the mapper; every automated ANAF test uses recorded fixtures or a fake.
awaiting: user response

## Tests

### 1. Run the opt-in live ANAF smoke (ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live; sends only the public CUI 14399840)
expected: Lookup returns status found with countyCode B. This proves the real ANAF v9 endpoint still matches the request shape and the mapper; every automated ANAF test uses recorded fixtures or a fake.
result: [pending]

### 2. Create the real deploy secrets and backup key, keep a second copy of the key in the password manager, bring the stack up, seed the real owner, and run one encrypted backup plus a decrypting restore-test
expected: Stack healthy through Caddy; backup.sh leaves one bh-*.dump.gpg; restore-test.sh prints RESTORE OK. The backup key exists in two places that are neither the repo nor the backup directory.
result: [pending]

### 3. Have the accountant confirm the seeded VAT exemption threshold (395000.00 from 2025-09-01, and the 300000.00 row from 2025-01-01, in migration 0005_seed_fiscal_rules.sql)
expected: Amount and effective date confirmed, or corrected by a new dated fiscal_parameters row. The migration marks both rows UNCONFIRMED.
result: [pending]

### 4. At go-live, create the real SmartBill invoice and proforma series through POST /v1/series using SmartBill's actual last issued numbers, then read GET /v1/series/:id/next for each
expected: The previewed next number equals SmartBill's last issued number + 1, with SmartBill's real prefix and pad width, checked against one real SmartBill document.
result: [pending]

## Summary

total: 4
passed: 0
issues: 0
pending: 4
skipped: 0
blocked: 0

## Gaps
