import type { CreateSeriesRequest, NextNumberResponse, PatchSeriesRequest, Series } from '@bh/contracts/numbering';
import { formatDocumentNumber, nextNumberFromLastIssued } from '@bh/fiscal/number-format';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../../db/client';
import { numberingSeries } from '../../db/schema/numbering';
import { pickFields, recordAudit } from '../../platform/audit/record';
import type { CompanyContext } from '../../platform/auth/context';
import { AppError, conflict, notFound } from '../../platform/http/errors';
import { isUniqueViolation } from '../company/vat-periods-service';

type SeriesRow = typeof numberingSeries.$inferSelect;

const AUDIT_FIELDS = ['documentType', 'prefix', 'padWidth', 'initialNextNumber', 'nextNumber', 'archivedAt'] as const;

const auditView = (row: SeriesRow) => {
  const picked = pickFields(row, AUDIT_FIELDS);
  return { ...picked, archivedAt: picked.archivedAt === null ? null : picked.archivedAt.toISOString() };
};

const preview = (row: SeriesRow): string => formatDocumentNumber(row.prefix, row.padWidth, row.nextNumber);

function toSeries(row: SeriesRow): Series {
  return {
    id: row.id,
    documentType: row.documentType,
    prefix: row.prefix,
    padWidth: row.padWidth,
    initialNextNumber: row.initialNextNumber,
    nextNumber: row.nextNumber,
    nextNumberPreview: preview(row),
    inUse: row.nextNumber > row.initialNextNumber,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const prefixTaken = () => conflict('A series with this prefix already exists for the company (archived series keep their prefix)');

/** Row lookup that always filters by the caller's company; another company's id is a 404. */
async function findSeries(tx: DbOrTx, ctx: CompanyContext, id: string, lock: boolean): Promise<SeriesRow> {
  const query = tx
    .select()
    .from(numberingSeries)
    .where(and(eq(numberingSeries.id, id), eq(numberingSeries.companyId, ctx.companyId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw notFound('series');
  return row;
}

export async function listSeries(db: Db, ctx: CompanyContext, includeArchived: boolean): Promise<Series[]> {
  const rows = await db
    .select()
    .from(numberingSeries)
    .where(
      and(eq(numberingSeries.companyId, ctx.companyId), ...(includeArchived ? [] : [isNull(numberingSeries.archivedAt)])),
    )
    .orderBy(asc(numberingSeries.documentType), asc(numberingSeries.prefix));
  return rows.map(toSeries);
}

export async function getSeries(db: Db, ctx: CompanyContext, id: string): Promise<Series> {
  return toSeries(await findSeries(db, ctx, id, false));
}

/**
 * Creates a series seeded from SmartBill's last issued number (D-06): both counters start at
 * lastIssuedNumber + 1. No historical numbers are imported (D-08).
 */
export async function createSeries(
  db: Db,
  ctx: CompanyContext,
  input: CreateSeriesRequest,
  now: Date,
  requestId?: string,
): Promise<Series> {
  const seed = nextNumberFromLastIssued(input.lastIssuedNumber);
  const row = await db.transaction(async (tx) => {
    let created: SeriesRow | undefined;
    try {
      [created] = await tx
        .insert(numberingSeries)
        .values({
          companyId: ctx.companyId,
          documentType: input.documentType,
          prefix: input.prefix,
          padWidth: input.padWidth,
          initialNextNumber: seed,
          nextNumber: seed,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw prefixTaken();
      throw err;
    }
    if (!created) throw new Error('insert returned no row');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      { action: 'series.created', entityType: 'numbering_series', entityId: created.id, payload: { after: auditView(created) } },
      requestId,
    );
    return created;
  });
  return toSeries(row);
}

/**
 * Changes prefix, pad width or the seed, and only while nothing has been allocated. The row is locked
 * first (so a concurrent allocateNumber waits), and the UPDATE repeats the guard
 * `next_number = initial_next_number` so the rule holds even if this function is ever called differently.
 * Nothing here can set next_number to an arbitrary value: a changed seed sets both counters to seed + 1.
 */
export async function patchSeries(
  db: Db,
  ctx: CompanyContext,
  id: string,
  input: PatchSeriesRequest,
  now: Date,
  requestId?: string,
): Promise<Series> {
  const row = await db.transaction(async (tx) => {
    const before = await findSeries(tx, ctx, id, true);
    if (before.archivedAt !== null) {
      throw new AppError('conflict', 409, 'The numbering series is archived and cannot be edited', { reason: 'series_archived' });
    }
    if (before.nextNumber !== before.initialNextNumber) {
      throw new AppError(
        'series_in_use',
        409,
        'A number was already issued from this series; prefix, pad width and seed can no longer change',
      );
    }
    const seed = input.lastIssuedNumber === undefined ? undefined : nextNumberFromLastIssued(input.lastIssuedNumber);
    let after: SeriesRow | undefined;
    try {
      [after] = await tx
        .update(numberingSeries)
        .set({
          ...(input.prefix === undefined ? {} : { prefix: input.prefix }),
          ...(input.padWidth === undefined ? {} : { padWidth: input.padWidth }),
          ...(seed === undefined ? {} : { initialNextNumber: seed, nextNumber: seed }),
          updatedAt: now,
        })
        .where(
          and(
            eq(numberingSeries.id, id),
            eq(numberingSeries.companyId, ctx.companyId),
            isNull(numberingSeries.archivedAt),
            sql`${numberingSeries.nextNumber} = ${numberingSeries.initialNextNumber}`,
          ),
        )
        .returning();
    } catch (err) {
      if (isUniqueViolation(err)) throw prefixTaken();
      throw err;
    }
    if (!after) throw new AppError('series_in_use', 409, 'The numbering series changed while it was being edited');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'series.updated',
        entityType: 'numbering_series',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return after;
  });
  return toSeries(row);
}

/** Read-only: what the next document of the series will be called. It changes nothing. */
export async function previewNextNumber(db: Db, ctx: CompanyContext, id: string): Promise<NextNumberResponse> {
  const row = await findSeries(db, ctx, id, false);
  return { nextNumber: row.nextNumber, formatted: preview(row) };
}

/** Archives a series (never deleted; the prefix stays reserved because issued numbers carry it). Idempotent. */
export async function archiveSeries(
  db: Db,
  ctx: CompanyContext,
  id: string,
  now: Date,
  requestId?: string,
): Promise<Series> {
  const row = await db.transaction(async (tx) => {
    const before = await findSeries(tx, ctx, id, true);
    if (before.archivedAt !== null) return before;
    const [after] = await tx
      .update(numberingSeries)
      .set({ archivedAt: now, updatedAt: now })
      .where(and(eq(numberingSeries.id, id), eq(numberingSeries.companyId, ctx.companyId)))
      .returning();
    if (!after) throw notFound('series');
    await recordAudit(
      tx,
      { companyId: ctx.companyId, userId: ctx.userId },
      {
        action: 'series.archived',
        entityType: 'numbering_series',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return after;
  });
  return toSeries(row);
}
