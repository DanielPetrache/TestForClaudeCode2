import type { BankAccount, CreateBankAccountRequest, PatchBankAccountRequest } from '@bh/contracts/company';
import { isValidIban, normalizeIban } from '@bh/fiscal/iban';
import { normalizeRoText } from '@bh/fiscal/ro-text';
import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { companyBankAccounts } from '../../db/schema/company';
import { pickFields, recordAudit } from '../../platform/audit/record';
import type { CompanyContext } from '../../platform/auth/context';
import { badRequest, conflict, notFound } from '../../platform/http/errors';
import { isUniqueViolation } from './vat-periods-service';

// The IBAN is business data and may appear in the audit payload; it is never written to logs.
const AUDIT_FIELDS = ['iban', 'bankName', 'currency', 'isDefault', 'archivedAt'] as const;

type AccountRow = typeof companyBankAccounts.$inferSelect;

function toBankAccount(row: AccountRow): BankAccount {
  return {
    id: row.id,
    iban: row.iban,
    bankName: row.bankName,
    currency: row.currency,
    isDefault: row.isDefault,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

const auditView = (row: AccountRow) => {
  const picked = pickFields(row, AUDIT_FIELDS);
  return { ...picked, archivedAt: picked.archivedAt === null ? null : picked.archivedAt.toISOString() };
};

async function findAccount(tx: DbOrTx, ctx: CompanyContext, id: string): Promise<AccountRow> {
  const [row] = await tx
    .select()
    .from(companyBankAccounts)
    .where(and(eq(companyBankAccounts.id, id), eq(companyBankAccounts.companyId, ctx.companyId)))
    .for('update');
  if (!row) throw notFound('bank account');
  return row;
}

/** Clears the default flag of every other active account of the company (before a new default is set). */
async function clearOtherDefaults(tx: DbOrTx, ctx: CompanyContext, exceptId?: string, now: Date = new Date()): Promise<void> {
  await tx
    .update(companyBankAccounts)
    .set({ isDefault: false, updatedAt: now })
    .where(
      and(
        eq(companyBankAccounts.companyId, ctx.companyId),
        eq(companyBankAccounts.isDefault, true),
        isNull(companyBankAccounts.archivedAt),
        ...(exceptId === undefined ? [] : [ne(companyBankAccounts.id, exceptId)]),
      ),
    );
}

export async function listBankAccounts(db: Db, ctx: CompanyContext, includeArchived: boolean): Promise<BankAccount[]> {
  const rows = await db
    .select()
    .from(companyBankAccounts)
    .where(
      and(
        eq(companyBankAccounts.companyId, ctx.companyId),
        ...(includeArchived ? [] : [isNull(companyBankAccounts.archivedAt)]),
      ),
    )
    .orderBy(asc(companyBankAccounts.createdAt), asc(companyBankAccounts.id));
  return rows.map(toBankAccount);
}

export async function createBankAccount(
  db: Db,
  ctx: CompanyContext,
  input: CreateBankAccountRequest,
  now: Date,
  requestId?: string,
): Promise<BankAccount> {
  const iban = normalizeIban(input.iban);
  if (!isValidIban(iban)) {
    throw badRequest('Invalid IBAN', [{ path: ['iban'], message: 'Not a valid IBAN (country, length or check digits)' }]);
  }
  return db.transaction(async (tx) => {
    if (input.isDefault) await clearOtherDefaults(tx, ctx, undefined, now);
    let row: AccountRow | undefined;
    try {
      [row] = await tx
        .insert(companyBankAccounts)
        .values({
          companyId: ctx.companyId,
          iban,
          bankName: input.bankName === undefined ? null : normalizeRoText(input.bankName),
          currency: input.currency,
          isDefault: input.isDefault,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('This IBAN is already on file for the company');
      throw err;
    }
    if (!row) throw new Error('insert returned no row');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.bank_account.created',
        entityType: 'company_bank_account',
        entityId: row.id,
        payload: { after: auditView(row) },
      },
      requestId,
    );
    return toBankAccount(row);
  });
}

export async function patchBankAccount(
  db: Db,
  ctx: CompanyContext,
  id: string,
  input: PatchBankAccountRequest,
  now: Date,
  requestId?: string,
): Promise<BankAccount> {
  return db.transaction(async (tx) => {
    const before = await findAccount(tx, ctx, id);
    if (before.archivedAt !== null) throw conflict('An archived bank account cannot be edited');
    if (input.isDefault === true) await clearOtherDefaults(tx, ctx, id, now);
    let after: AccountRow | undefined;
    try {
      [after] = await tx
        .update(companyBankAccounts)
        .set({
          bankName: input.bankName === undefined ? before.bankName : input.bankName === null ? null : normalizeRoText(input.bankName),
          currency: input.currency ?? before.currency,
          isDefault: input.isDefault ?? before.isDefault,
          updatedAt: now,
        })
        .where(and(eq(companyBankAccounts.id, id), eq(companyBankAccounts.companyId, ctx.companyId)))
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict('Another account is already the default');
      throw err;
    }
    if (!after) throw notFound('bank account');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.bank_account.updated',
        entityType: 'company_bank_account',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return toBankAccount(after);
  });
}

/** Archives an account (it may be printed on issued invoices, so it is never deleted). Idempotent. */
export async function archiveBankAccount(
  db: Db,
  ctx: CompanyContext,
  id: string,
  now: Date,
  requestId?: string,
): Promise<BankAccount> {
  return db.transaction(async (tx) => {
    const before = await findAccount(tx, ctx, id);
    if (before.archivedAt !== null) return toBankAccount(before);
    const [after] = await tx
      .update(companyBankAccounts)
      .set({ archivedAt: now, isDefault: false, updatedAt: now })
      .where(and(eq(companyBankAccounts.id, id), eq(companyBankAccounts.companyId, ctx.companyId)))
      .returning();
    if (!after) throw notFound('bank account');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'company.bank_account.archived',
        entityType: 'company_bank_account',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return toBankAccount(after);
  });
}
