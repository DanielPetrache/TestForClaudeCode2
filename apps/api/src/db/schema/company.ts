import { sql } from 'drizzle-orm';
import { check, date, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { companies } from './identity';

/**
 * VAT status periods, effective-dated by start date only (ADR 0001): a row is in force from
 * valid_from until the next row's valid_from, so gaps and overlaps cannot exist. Nothing seeds or
 * defaults a row; the owner supplies every period.
 */
export const companyVatPeriods = pgTable(
  'company_vat_periods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    status: text('status').notNull(),
    vatNumber: text('vat_number'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('company_vat_periods_company_valid_from_unique').on(t.companyId, t.validFrom),
    check('company_vat_periods_status_check', sql`${t.status} in ('non_payer', 'payer')`),
    check('company_vat_periods_payer_vat_number_check', sql`(${t.status} = 'payer') = (${t.vatNumber} is not null)`),
  ],
);
