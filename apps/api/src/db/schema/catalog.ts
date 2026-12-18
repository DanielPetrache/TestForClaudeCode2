import { sql } from 'drizzle-orm';
import { char, check, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { companies } from './identity';

/**
 * Services the PFA sells (BASE-04). A service stores only its VAT *category*: the rate in force on a
 * given date is resolved from the dated vat_rates table (ADR 0001), so a rate change never needs a
 * data migration of the catalog. `unit_price` is the net price as NUMERIC(14,4); Drizzle returns it
 * as a string and nothing in this module turns it into a JS number.
 *
 * `name_key` is computed by the application (roNameKey: NFC, comma-below, lower-case) so the
 * uniqueness of active names does not depend on the database locale.
 */
export const services = pgTable(
  'services',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    description: text('description'),
    unitCode: text('unit_code').$type<'C62' | 'HUR' | 'DAY' | 'MON'>().notNull().default('C62'),
    unitPrice: numeric('unit_price', { precision: 14, scale: 4, mode: 'string' }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('RON'),
    vatCategory: text('vat_category').$type<'standard' | 'reduced' | 'zero' | 'exempt'>().notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('services_unit_code_check', sql`${t.unitCode} in ('C62', 'HUR', 'DAY', 'MON')`),
    check('services_unit_price_check', sql`${t.unitPrice} >= 0`),
    check('services_currency_check', sql`${t.currency} = 'RON'`),
    check('services_vat_category_check', sql`${t.vatCategory} in ('standard', 'reduced', 'zero', 'exempt')`),
    uniqueIndex('services_company_name_key_active_idx')
      .on(t.companyId, t.nameKey)
      .where(sql`${t.archivedAt} is null`),
  ],
);
