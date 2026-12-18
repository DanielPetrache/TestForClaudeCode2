import { sql } from 'drizzle-orm';
import { check, integer, pgTable, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { companies } from './identity';

/**
 * Document number series (BASE-05, D-05 to D-08). The counter *is* the row: allocateNumber runs
 * `UPDATE ... SET next_number = next_number + 1 ... RETURNING` inside the caller's transaction, so the
 * row lock lasts until the invoice insert commits or rolls back and a rollback burns no number
 * (ADR 0002). There is deliberately no sequence, no identity column and no default on the counters:
 * a database sequence leaves gaps on rollback, which a fiscal numbering must not.
 *
 * `initial_next_number` records the seed (SmartBill's last issued number + 1, D-06); the seed and the
 * prefix can be edited only while next_number = initial_next_number, i.e. before the first allocation.
 */
export const numberingSeries = pgTable(
  'numbering_series',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    documentType: text('document_type').$type<'invoice' | 'proforma'>().notNull(),
    prefix: text('prefix').notNull(),
    padWidth: smallint('pad_width').notNull().default(4),
    initialNextNumber: integer('initial_next_number').notNull(),
    nextNumber: integer('next_number').notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('numbering_series_document_type_check', sql`${t.documentType} in ('invoice', 'proforma')`),
    check('numbering_series_prefix_check', sql`${t.prefix} ~ '^[A-Z0-9]{1,10}$'`),
    check('numbering_series_pad_width_check', sql`${t.padWidth} between 1 and 10`),
    check(
      'numbering_series_counter_check',
      sql`${t.initialNextNumber} >= 1 and ${t.nextNumber} >= ${t.initialNextNumber}`,
    ),
    // A prefix stays reserved after archiving: issued numbers carry it.
    unique('numbering_series_company_prefix_unique').on(t.companyId, t.prefix),
  ],
);
