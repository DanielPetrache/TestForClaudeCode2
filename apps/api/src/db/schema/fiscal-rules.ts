import { sql } from 'drizzle-orm';
import { check, date, numeric, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

/**
 * Country-level reference data: no company_id (allow-listed in the schema-invariants test).
 * Effective dating is start-date-only, like company_vat_periods (ADR 0001).
 */
export const vatRates = pgTable(
  'vat_rates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    category: text('category').notNull(),
    rate: numeric('rate', { precision: 5, scale: 2 }).notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    source: text('source').notNull(),
  },
  (t) => [
    unique('vat_rates_category_valid_from_unique').on(t.category, t.validFrom),
    check('vat_rates_category_check', sql`${t.category} in ('standard', 'reduced')`),
  ],
);

/** Dated numeric fiscal parameters, for example the VAT exemption threshold. */
export const fiscalParameters = pgTable(
  'fiscal_parameters',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    key: text('key').notNull(),
    value: numeric('value', { precision: 14, scale: 2 }).notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    source: text('source').notNull(),
  },
  (t) => [unique('fiscal_parameters_key_valid_from_unique').on(t.key, t.validFrom)],
);
