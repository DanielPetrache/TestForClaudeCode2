import type { CreateServiceRequest, PatchServiceRequest, Service } from '@bh/contracts/catalog';
import { todayBucharest } from '@bh/fiscal/dates';
import { normalizeRoText, roNameKey } from '@bh/fiscal/ro-text';
import { vatRateOn, type VatRateRow } from '@bh/fiscal/vat-resolve';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { services } from '../../db/schema/catalog';
import { pickFields, recordAudit } from '../../platform/audit/record';
import type { CompanyContext } from '../../platform/auth/context';
import { conflict, notFound } from '../../platform/http/errors';
import { isUniqueViolation } from '../company/vat-periods-service';
import { loadVatRates } from '../fiscal-rules/repo';

type ServiceRow = typeof services.$inferSelect;

/** Everything about a service that is worth keeping in the audit trail (the stored, normalised form). */
const AUDIT_FIELDS = ['name', 'description', 'unitPrice', 'unitCode', 'currency', 'vatCategory', 'archivedAt'] as const;

const auditView = (row: ServiceRow) => {
  const picked = pickFields(row, AUDIT_FIELDS);
  return { ...picked, archivedAt: picked.archivedAt === null ? null : picked.archivedAt.toISOString() };
};

/**
 * The response form. `unit_price` is the string Postgres returns for NUMERIC(14,4) (always four
 * decimals); it is passed through untouched, never parsed into a JS number.
 */
function toService(row: ServiceRow, rates: readonly VatRateRow[], today: string): Service {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    unitPrice: row.unitPrice,
    unitCode: row.unitCode,
    currency: 'RON',
    vatCategory: row.vatCategory,
    vatRateEffective: vatRateOn(rates, row.vatCategory, today),
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Rates are loaded once per request, then resolved by date with the single @bh/fiscal resolver. */
async function view(db: DbOrTx, rows: readonly ServiceRow[], now: Date): Promise<Service[]> {
  const rates = await loadVatRates(db);
  const today = todayBucharest(now);
  return rows.map((row) => toService(row, rates, today));
}

const nameConflict = () => conflict('An active service with this name already exists');

/** Row lookup that always filters by the caller's company; another company's id is a 404. */
async function findService(tx: DbOrTx, ctx: CompanyContext, id: string, lock: boolean): Promise<ServiceRow> {
  const query = tx
    .select()
    .from(services)
    .where(and(eq(services.id, id), eq(services.companyId, ctx.companyId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw notFound('service');
  return row;
}

const optionalText = (value: string | null | undefined): string | null => {
  if (value === undefined || value === null) return null;
  const normalised = normalizeRoText(value);
  return normalised === '' ? null : normalised;
};

export async function listServices(db: Db, ctx: CompanyContext, includeArchived: boolean, now: Date): Promise<Service[]> {
  const rows = await db
    .select()
    .from(services)
    .where(and(eq(services.companyId, ctx.companyId), ...(includeArchived ? [] : [isNull(services.archivedAt)])))
    .orderBy(asc(services.nameKey), asc(services.id));
  return view(db, rows, now);
}

export async function getService(db: Db, ctx: CompanyContext, id: string, now: Date): Promise<Service> {
  const row = await findService(db, ctx, id, false);
  const [out] = await view(db, [row], now);
  if (!out) throw notFound('service');
  return out;
}

export async function createService(
  db: Db,
  ctx: CompanyContext,
  input: CreateServiceRequest,
  now: Date,
  requestId?: string,
): Promise<Service> {
  const name = normalizeRoText(input.name);
  const row = await db.transaction(async (tx) => {
    let created: ServiceRow | undefined;
    try {
      [created] = await tx
        .insert(services)
        .values({
          companyId: ctx.companyId,
          name,
          nameKey: roNameKey(name),
          description: optionalText(input.description),
          unitPrice: input.unitPrice,
          unitCode: input.unitCode,
          vatCategory: input.vatCategory,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw nameConflict();
      throw err;
    }
    if (!created) throw new Error('insert returned no row');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      { action: 'service.created', entityType: 'service', entityId: created.id, payload: { after: auditView(created) } },
      requestId,
    );
    return created;
  });
  const [out] = await view(db, [row], now);
  if (!out) throw new Error('view returned no row');
  return out;
}

export async function patchService(
  db: Db,
  ctx: CompanyContext,
  id: string,
  input: PatchServiceRequest,
  now: Date,
  requestId?: string,
): Promise<Service> {
  const row = await db.transaction(async (tx) => {
    const before = await findService(tx, ctx, id, true);
    const name = input.name === undefined ? before.name : normalizeRoText(input.name);
    let after: ServiceRow | undefined;
    try {
      [after] = await tx
        .update(services)
        .set({
          name,
          nameKey: input.name === undefined ? before.nameKey : roNameKey(name),
          description: input.description === undefined ? before.description : optionalText(input.description),
          unitPrice: input.unitPrice ?? before.unitPrice,
          unitCode: input.unitCode ?? before.unitCode,
          vatCategory: input.vatCategory ?? before.vatCategory,
          updatedAt: now,
        })
        .where(and(eq(services.id, id), eq(services.companyId, ctx.companyId)))
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw nameConflict();
      throw err;
    }
    if (!after) throw notFound('service');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'service.updated',
        entityType: 'service',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return after;
  });
  const [out] = await view(db, [row], now);
  if (!out) throw new Error('view returned no row');
  return out;
}

async function setArchived(
  db: Db,
  ctx: CompanyContext,
  id: string,
  archive: boolean,
  now: Date,
  requestId?: string,
): Promise<Service> {
  const row = await db.transaction(async (tx) => {
    const before = await findService(tx, ctx, id, true);
    if ((before.archivedAt !== null) === archive) return before; // already in the requested state: idempotent
    let after: ServiceRow | undefined;
    try {
      [after] = await tx
        .update(services)
        .set({ archivedAt: archive ? now : null, updatedAt: now })
        .where(and(eq(services.id, id), eq(services.companyId, ctx.companyId)))
        .returning();
    } catch (err) {
      // Restoring brings the name back into the partial unique index of active rows.
      if (isUniqueViolation(err)) throw conflict('Another active service already uses this name; rename it before restoring');
      throw err;
    }
    if (!after) throw notFound('service');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: archive ? 'service.archived' : 'service.restored',
        entityType: 'service',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return after;
  });
  const [out] = await view(db, [row], now);
  if (!out) throw new Error('view returned no row');
  return out;
}

export const archiveService = (db: Db, ctx: CompanyContext, id: string, now: Date, requestId?: string) =>
  setArchived(db, ctx, id, true, now, requestId);

export const restoreService = (db: Db, ctx: CompanyContext, id: string, now: Date, requestId?: string) =>
  setArchived(db, ctx, id, false, now, requestId);
