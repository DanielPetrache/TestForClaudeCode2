import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** The PFA. company_id on every business table points here (single company in code, multi-company ready). */
export const companies = pgTable(
  'companies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    legalName: text('legal_name').notNull(),
    entityType: text('entity_type').notNull().default('pfa'),
    // CUI (2-10 digits) or CNP (13 digits): the owner enters whichever identifier they hold (RESEARCH A1).
    fiscalCode: text('fiscal_code'),
    registrationNumber: text('registration_number'),
    caenCode: text('caen_code'),
    country: char('country', { length: 2 }).notNull().default('RO'),
    countyCode: text('county_code'),
    sector: smallint('sector'),
    city: text('city'),
    street: text('street'),
    streetNumber: text('street_number'),
    addressDetails: text('address_details'),
    postalCode: text('postal_code'),
    email: text('email'),
    phone: text('phone'),
    fiscalLockDate: date('fiscal_lock_date', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('companies_entity_type_check', sql`${t.entityType} in ('pfa')`),
    check('companies_fiscal_code_check', sql`${t.fiscalCode} is null or ${t.fiscalCode} ~ '^[0-9]{2,13}$'`),
    check('companies_caen_code_check', sql`${t.caenCode} is null or ${t.caenCode} ~ '^[0-9]{4}$'`),
    check(
      'companies_sector_check',
      sql`${t.sector} is null or (${t.countyCode} = 'B' and ${t.sector} between 1 and 6)`,
    ),
  ],
);

/** Owner login accounts. User-scoped, so no company_id (RESEARCH Pattern 5). */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('users_email_unique').on(sql`lower(${t.email})`)],
);

export const companyMembers = pgTable(
  'company_members',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    role: text('role').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.companyId] }),
    check('company_members_role_check', sql`${t.role} in ('owner')`),
  ],
);

/**
 * Refresh tokens (D-10). User-scoped, so no company_id. Only the SHA-256 hex of the token is
 * stored; rows of one login session share a family_id so reuse of a rotated token can revoke
 * the whole family.
 */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    familyId: uuid('family_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: text('token_hash').notNull().unique(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [index('refresh_tokens_user_idx').on(t.userId), index('refresh_tokens_family_idx').on(t.familyId)],
);
