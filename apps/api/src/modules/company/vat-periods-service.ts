import type { CreateVatPeriodRequest, PatchVatPeriodRequest, VatPeriod, VatStatusResponse } from '@bh/contracts/company';
import { isValidVatNumber } from '@bh/fiscal/cui';
import { vatStatusOn } from '@bh/fiscal/vat-resolve';
import { and, asc, eq } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { companyVatPeriods } from '../../db/schema/company';
import { companies } from '../../db/schema/identity';
import { pickFields, recordAudit } from '../../platform/audit/record';
import type { CompanyContext } from '../../platform/auth/context';
import { AppError, badRequest, conflict, notFound } from '../../platform/http/errors';

const VAT_PERIOD_FIELDS = ['validFrom', 'status', 'vatNumber', 'note'] as const;

type PeriodRow = typeof companyVatPeriods.$inferSelect;

/** True for a PostgreSQL unique violation (23505), also when drizzle wraps it as the cause of its own error. */
export function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth++) {
    if ((current as { code?: unknown }).code === '23505') return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function toVatPeriod(row: PeriodRow): VatPeriod {
  return {
    id: row.id,
    validFrom: row.validFrom,
    status: row.status as VatPeriod['status'],
    vatNumber: row.vatNumber,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  };
}

const lockError = (date: string, lockDate: string): AppError =>
  new AppError(
    'fiscal_lock',
    409,
    `VAT status history up to ${lockDate} is locked by issued invoices; period date ${date} is not allowed`,
  );

/** Locks the company row (SELECT ... FOR UPDATE) and returns its fiscal_lock_date. */
async function lockCompanyRow(tx: DbOrTx, companyId: string): Promise<string | null> {
  const [company] = await tx
    .select({ fiscalLockDate: companies.fiscalLockDate })
    .from(companies)
    .where(eq(companies.id, companyId))
    .for('update');
  if (!company) throw notFound('company');
  return company.fiscalLockDate;
}

function refuseIfLocked(lock: string | null, dates: readonly string[]): void {
  if (lock === null) return;
  for (const date of dates) {
    if (date <= lock) throw lockError(date, lock);
  }
}

/**
 * Fiscal-lock guard (T-1-23). Locks the company row so a concurrent issue transaction that moves
 * fiscal_lock_date cannot slip between this check and the write, then refuses every given date
 * that is on or before the lock date with 409 fiscal_lock.
 */
export async function assertNotLocked(tx: DbOrTx, companyId: string, ...dates: string[]): Promise<void> {
  refuseIfLocked(await lockCompanyRow(tx, companyId), dates);
}

/** Canonical VAT number: no whitespace, upper case; must be RO plus a CUI with a valid check digit. */
function checkedVatNumber(raw: string): string {
  const value = raw.replace(/\s+/g, '').toUpperCase();
  if (!isValidVatNumber(value)) {
    throw badRequest('Invalid VAT number', [{ path: ['vatNumber'], message: 'Expected RO followed by a valid CUI' }]);
  }
  return value;
}

/** payer <=> vatNumber present; validates and canonicalises the number. */
function checkedRegime(status: string, vatNumber: string | null): string | null {
  if (status === 'payer') {
    if (vatNumber === null) {
      throw badRequest('A VAT payer period needs a VAT number', [{ path: ['vatNumber'], message: 'Required for payer' }]);
    }
    return checkedVatNumber(vatNumber);
  }
  if (vatNumber !== null) {
    throw badRequest('A non-payer period must not have a VAT number', [
      { path: ['vatNumber'], message: 'Not allowed for non_payer' },
    ]);
  }
  return null;
}

async function findPeriod(tx: DbOrTx, ctx: CompanyContext, id: string): Promise<PeriodRow> {
  const [row] = await tx
    .select()
    .from(companyVatPeriods)
    .where(and(eq(companyVatPeriods.id, id), eq(companyVatPeriods.companyId, ctx.companyId)))
    .limit(1);
  if (!row) throw notFound('VAT period');
  return row;
}

export async function listVatPeriods(db: Db, ctx: CompanyContext): Promise<VatPeriod[]> {
  const rows = await db
    .select()
    .from(companyVatPeriods)
    .where(eq(companyVatPeriods.companyId, ctx.companyId))
    .orderBy(asc(companyVatPeriods.validFrom));
  return rows.map(toVatPeriod);
}

export async function createVatPeriod(
  db: Db,
  ctx: CompanyContext,
  input: CreateVatPeriodRequest,
  requestId?: string,
): Promise<VatPeriod> {
  const vatNumber = checkedRegime(input.status, input.vatNumber ?? null);
  return db.transaction(async (tx) => {
    await assertNotLocked(tx, ctx.companyId, input.validFrom);
    let row: PeriodRow | undefined;
    try {
      [row] = await tx
        .insert(companyVatPeriods)
        .values({
          companyId: ctx.companyId,
          validFrom: input.validFrom,
          status: input.status,
          vatNumber,
          note: input.note ?? null,
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict(`A VAT period starting ${input.validFrom} already exists`);
      throw err;
    }
    if (!row) throw new Error('insert returned no row');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.vat_period.created',
        entityType: 'company_vat_period',
        entityId: row.id,
        payload: { after: pickFields(row, VAT_PERIOD_FIELDS) },
      },
      requestId,
    );
    return toVatPeriod(row);
  });
}

export async function patchVatPeriod(
  db: Db,
  ctx: CompanyContext,
  id: string,
  input: PatchVatPeriodRequest,
  requestId?: string,
): Promise<VatPeriod> {
  return db.transaction(async (tx) => {
    // Lock the company row first, then resolve the period inside this company only (404 for foreign ids).
    const lock = await lockCompanyRow(tx, ctx.companyId);
    const before = await findPeriod(tx, ctx, id);
    const validFrom = input.validFrom ?? before.validFrom;
    refuseIfLocked(lock, [before.validFrom, validFrom]);

    const status = input.status ?? before.status;
    const vatNumber = checkedRegime(status, input.vatNumber === undefined ? before.vatNumber : input.vatNumber);
    const note = input.note === undefined ? before.note : input.note;

    let after: PeriodRow | undefined;
    try {
      [after] = await tx
        .update(companyVatPeriods)
        .set({ validFrom, status, vatNumber, note })
        .where(and(eq(companyVatPeriods.id, id), eq(companyVatPeriods.companyId, ctx.companyId)))
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict(`A VAT period starting ${validFrom} already exists`);
      throw err;
    }
    if (!after) throw notFound('VAT period');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.vat_period.updated',
        entityType: 'company_vat_period',
        entityId: id,
        payload: { before: pickFields(before, VAT_PERIOD_FIELDS), after: pickFields(after, VAT_PERIOD_FIELDS) },
      },
      requestId,
    );
    return toVatPeriod(after);
  });
}

export async function deleteVatPeriod(db: Db, ctx: CompanyContext, id: string, requestId?: string): Promise<void> {
  await db.transaction(async (tx) => {
    const lock = await lockCompanyRow(tx, ctx.companyId);
    const before = await findPeriod(tx, ctx, id);
    refuseIfLocked(lock, [before.validFrom]);
    await tx
      .delete(companyVatPeriods)
      .where(and(eq(companyVatPeriods.id, id), eq(companyVatPeriods.companyId, ctx.companyId)));
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.vat_period.deleted',
        entityType: 'company_vat_period',
        entityId: id,
        payload: { before: pickFields(before, VAT_PERIOD_FIELDS) },
      },
      requestId,
    );
  });
}

/** The regime in force on `date`, resolved by the single @bh/fiscal resolver; 404 no_regime_on_date when none. */
export async function vatStatusOnDate(db: Db, ctx: CompanyContext, date: string): Promise<VatStatusResponse> {
  const rows = await listVatPeriods(db, ctx);
  const period = vatStatusOn(rows, date);
  if (!period) {
    throw new AppError('no_regime_on_date', 404, `No VAT regime is defined on ${date}`);
  }
  return { validFrom: period.validFrom, status: period.status, vatNumber: period.vatNumber };
}
