import { sql } from 'drizzle-orm';
import { boolean, char, check, date, pgTable, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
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

/**
 * Company bank accounts. Accounts are archived, never deleted (they may appear on issued
 * invoices). At most one active account per company is the default.
 */
export const companyBankAccounts = pgTable(
  'company_bank_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    // Electronic format (upper case, no spaces), validated with mod-97 before insert.
    iban: text('iban').notNull(),
    bankName: text('bank_name'),
    currency: char('currency', { length: 3 }).notNull().default('RON'),
    isDefault: boolean('is_default').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('company_bank_accounts_company_iban_unique').on(t.companyId, t.iban),
    check('company_bank_accounts_currency_check', sql`${t.currency} ~ '^[A-Z]{3}$'`),
    uniqueIndex('company_bank_accounts_one_default_idx')
      .on(t.companyId)
      .where(sql`${t.isDefault} and ${t.archivedAt} is null`),
  ],
);
