import { PutCompanyRequest, type CompanyProfile } from '@bh/contracts/company';
import { isValidFiscalCode, normalizeCui } from '@bh/fiscal/cui';
import { normalizeRoText } from '@bh/fiscal/ro-text';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { companies } from '../../db/schema/identity';
import { pickFields, recordAudit } from '../../platform/audit/record';
import type { CompanyContext } from '../../platform/auth/context';
import { notFound } from '../../platform/http/errors';

/**
 * The fiscal code as stored: digits only. A 13-digit value is a CNP (RESEARCH A1); anything
 * else goes through normalizeCui (drops spaces and a leading RO). Null when it is neither.
 */
export function canonicalFiscalCode(raw: string): string | null {
  const compact = raw.replace(/\s+/g, '');
  if (/^\d{13}$/.test(compact)) return compact;
  return normalizeCui(compact);
}

/** PUT body: the shared contract plus the @bh/fiscal check of the fiscal code (check digit or CNP format). */
export const PutCompanyBody = PutCompanyRequest.superRefine((value, ctx) => {
  const code = canonicalFiscalCode(value.fiscalCode);
  if (code === null || !isValidFiscalCode(code)) {
    ctx.addIssue({
      code: 'custom',
      path: ['fiscalCode'],
      message: 'Invalid fiscal code: expected a CUI with a valid check digit or a 13-digit CNP',
    });
  }
});

const EDITABLE_COLUMNS = [
  'legalName',
  'fiscalCode',
  'registrationNumber',
  'caenCode',
  'country',
  'countyCode',
  'sector',
  'city',
  'street',
  'streetNumber',
  'addressDetails',
  'postalCode',
  'email',
  'phone',
] as const;

type CompanyRow = typeof companies.$inferSelect;

/**
 * A CNP-format fiscal code is personal data and the audit trail is append-only, so the audit
 * payload keeps only the last four digits of a 13-digit value.
 */
function maskForAudit(row: Pick<CompanyRow, (typeof EDITABLE_COLUMNS)[number]>) {
  const picked = pickFields(row, EDITABLE_COLUMNS);
  if (picked.fiscalCode !== null && picked.fiscalCode !== undefined && /^\d{13}$/.test(picked.fiscalCode)) {
    return { ...picked, fiscalCode: `*********${picked.fiscalCode.slice(-4)}` };
  }
  return picked;
}

function toProfile(row: CompanyRow): CompanyProfile {
  return {
    id: row.id,
    legalName: row.legalName,
    entityType: 'pfa',
    fiscalCode: row.fiscalCode,
    registrationNumber: row.registrationNumber,
    caenCode: row.caenCode,
    address: {
      country: 'RO',
      countyCode: row.countyCode as CompanyProfile['address']['countyCode'],
      sector: row.sector,
      city: row.city,
      street: row.street,
      streetNumber: row.streetNumber,
      addressDetails: row.addressDetails,
      postalCode: row.postalCode,
    },
    email: row.email,
    phone: row.phone,
    fiscalLockDate: row.fiscalLockDate,
  };
}

export async function getCompany(db: Db, ctx: CompanyContext): Promise<CompanyProfile> {
  const [row] = await db.select().from(companies).where(eq(companies.id, ctx.companyId)).limit(1);
  if (!row) throw notFound('company');
  return toProfile(row);
}

const text = (value: string | undefined): string | null => (value === undefined ? null : normalizeRoText(value));

export async function putCompany(
  db: Db,
  ctx: CompanyContext,
  input: PutCompanyRequest,
  now: Date,
  requestId?: string,
): Promise<CompanyProfile> {
  const fiscalCode = canonicalFiscalCode(input.fiscalCode);
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(companies).where(eq(companies.id, ctx.companyId)).for('update');
    if (!before) throw notFound('company');

    const [after] = await tx
      .update(companies)
      .set({
        legalName: normalizeRoText(input.legalName),
        fiscalCode,
        registrationNumber: text(input.registrationNumber),
        caenCode: input.caenCode ?? null,
        country: input.address.country,
        countyCode: input.address.countyCode,
        sector: input.address.sector ?? null,
        city: normalizeRoText(input.address.city),
        street: text(input.address.street),
        streetNumber: text(input.address.streetNumber),
        addressDetails: text(input.address.addressDetails),
        postalCode: input.address.postalCode ?? null,
        email: input.email ?? null,
        phone: text(input.phone),
        updatedAt: now,
      })
      .where(eq(companies.id, ctx.companyId))
      .returning();
    if (!after) throw notFound('company');

    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.updated',
        entityType: 'company',
        entityId: ctx.companyId,
        payload: { before: maskForAudit(before), after: maskForAudit(after) },
      },
      requestId,
    );
    return toProfile(after);
  });
}
