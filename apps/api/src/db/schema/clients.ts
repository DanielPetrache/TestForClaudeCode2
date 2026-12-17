import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companies } from './identity';

/**
 * Clients of the PFA, three kinds in one table (ADR 0003): a Romanian company (CUI), an individual
 * (optional CNP, stored only as AES-256-GCM ciphertext) and a foreign client. The CHECK constraints
 * mirror the Zod rules so the database rejects an inconsistent row even if the API were bypassed.
 *
 * `id` has a default but the application always supplies it: the CNP ciphertext is bound to the
 * client id (AAD `client:<id>:cnp`), so the id must be known before the insert.
 */
export const clients = pgTable(
  'clients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    clientType: text('client_type').$type<'ro_company' | 'individual' | 'foreign'>().notNull(),
    name: text('name').notNull(),
    // Digits only, no RO prefix. Unique per company, archived clients included.
    cui: text('cui'),
    // "v1:" + base64(iv | tag | ciphertext); never plaintext.
    cnpEncrypted: text('cnp_encrypted'),
    vatPayer: boolean('vat_payer'),
    vatPayerCheckedAt: timestamp('vat_payer_checked_at', { withTimezone: true }),
    registrationNumber: text('registration_number'),
    country: char('country', { length: 2 }).notNull().default('RO'),
    countyCode: text('county_code'),
    sector: smallint('sector'),
    city: text('city').notNull(),
    street: text('street'),
    streetNumber: text('street_number'),
    addressDetails: text('address_details'),
    postalCode: text('postal_code'),
    foreignTaxId: text('foreign_tax_id'),
    email: text('email'),
    phone: text('phone'),
    // Set only from a found result the server itself obtained from ANAF (D-02, D-03).
    anafVerifiedAt: timestamp('anaf_verified_at', { withTimezone: true }),
    anafSnapshot: jsonb('anaf_snapshot'),
    anafInactive: boolean('anaf_inactive'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('clients_client_type_check', sql`${t.clientType} in ('ro_company', 'individual', 'foreign')`),
    check(
      'clients_ro_company_cui_check',
      sql`${t.clientType} <> 'ro_company' or (${t.cui} is not null and ${t.cui} ~ '^[0-9]{2,10}$')`,
    ),
    check('clients_cui_type_check', sql`${t.cui} is null or ${t.clientType} = 'ro_company'`),
    check('clients_cnp_type_check', sql`${t.cnpEncrypted} is null or ${t.clientType} = 'individual'`),
    check('clients_foreign_country_check', sql`${t.clientType} <> 'foreign' or ${t.country} <> 'RO'`),
    check('clients_ro_company_country_check', sql`${t.clientType} <> 'ro_company' or ${t.country} = 'RO'`),
    check('clients_county_country_check', sql`${t.countyCode} is null or ${t.country} = 'RO'`),
    check('clients_ro_county_required_check', sql`${t.country} <> 'RO' or ${t.countyCode} is not null`),
    check(
      'clients_sector_check',
      sql`${t.sector} is null or (${t.countyCode} is not null and ${t.countyCode} = 'B' and ${t.sector} between 1 and 6)`,
    ),
    check('clients_bucharest_sector_check', sql`${t.countyCode} is distinct from 'B' or ${t.sector} is not null`),
    check('clients_foreign_tax_id_type_check', sql`${t.foreignTaxId} is null or ${t.clientType} = 'foreign'`),
    uniqueIndex('clients_company_cui_unique_idx')
      .on(t.companyId, t.cui)
      .where(sql`${t.cui} is not null`),
    index('clients_company_archived_idx').on(t.companyId, t.archivedAt),
  ],
);
