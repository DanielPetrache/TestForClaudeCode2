-- Dated fiscal rules stored as data (ADR 0001), never as constants in code.
-- VAT rates: 19% / 9% until 2025-07-31, 21% / 11% from 2025-08-01 (Law 141/2025).
INSERT INTO "vat_rates" ("category", "rate", "valid_from", "source") VALUES
  ('standard', 19.00, '2025-01-01', 'Law 141/2025; EY tax alert 2025-1622'),
  ('standard', 21.00, '2025-08-01', 'Law 141/2025; EY tax alert 2025-1622'),
  ('reduced', 9.00, '2025-01-01', 'Law 141/2025; EY tax alert 2025-1622'),
  ('reduced', 11.00, '2025-08-01', 'Law 141/2025; EY tax alert 2025-1622');
--> statement-breakpoint
-- VAT exemption threshold (lei). The 395000.00 value and its 2025-09-01 date are NOT confirmed
-- (RESEARCH A3); an accountant must confirm them before Phase 5 consumes this parameter.
INSERT INTO "fiscal_parameters" ("key", "value", "valid_from", "source") VALUES
  ('vat_exemption_threshold', 300000.00, '2025-01-01', 'Carried from project research; unconfirmed, accountant review required'),
  ('vat_exemption_threshold', 395000.00, '2025-09-01', 'UNCONFIRMED (RESEARCH A3): date and amount carried from project research, accountant confirmation required before Phase 5');
