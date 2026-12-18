import { formatDocumentNumber } from '@bh/fiscal/number-format';
import { and, eq, sql } from 'drizzle-orm';
import type { DbTx } from '../../db/client';
import { numberingSeries } from '../../db/schema/numbering';
import type { CompanyContext } from '../../platform/auth/context';
import { AppError, notFound } from '../../platform/http/errors';

export interface AllocatedNumber {
  number: number;
  formatted: string;
  prefix: string;
}

/**
 * Takes the next number of a series (BASE-05, ADR 0002). Phase 2 calls it inside the transaction that
 * inserts the invoice.
 *
 * It runs one `UPDATE numbering_series SET next_number = next_number + 1 ... RETURNING` on the
 * transaction it is given and never opens a transaction of its own: the row lock taken by the UPDATE
 * lasts until the caller commits or rolls back, so concurrent issuers queue on the row, a rollback
 * burns no number, and no database sequence is involved (a sequence leaves gaps on rollback).
 */
export async function allocateNumber(tx: DbTx, ctx: CompanyContext, seriesId: string): Promise<AllocatedNumber> {
  const updated = await tx.execute<{ number: number; prefix: string; pad_width: number }>(sql`
    UPDATE numbering_series
       SET next_number = next_number + 1, updated_at = now()
     WHERE id = ${seriesId} AND company_id = ${ctx.companyId} AND archived_at IS NULL
 RETURNING next_number - 1 AS number, prefix, pad_width`);
  const row = updated.rows[0];
  if (row) {
    return { number: row.number, prefix: row.prefix, formatted: formatDocumentNumber(row.prefix, row.pad_width, row.number) };
  }
  // Zero rows: the series is archived (409) or is not this company's (404, never revealing which).
  const [existing] = await tx
    .select({ archivedAt: numberingSeries.archivedAt })
    .from(numberingSeries)
    .where(and(eq(numberingSeries.id, seriesId), eq(numberingSeries.companyId, ctx.companyId)));
  if (!existing) throw notFound('series');
  throw new AppError('conflict', 409, 'The numbering series is archived and cannot issue numbers', { reason: 'series_archived' });
}
