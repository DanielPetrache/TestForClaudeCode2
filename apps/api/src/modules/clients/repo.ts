import { and, asc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { clients } from '../../db/schema/clients';
import type { CompanyContext } from '../../platform/auth/context';

export type ClientRow = typeof clients.$inferSelect;
export type ClientInsert = typeof clients.$inferInsert;

export const SEARCH_LIMIT = 50;

/** Escapes the LIKE wildcards (backslash first) so q is matched literally under ESCAPE '\'. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** One client of the caller's company, optionally row-locked for a read-modify-write. */
export async function findClient(
  q: DbOrTx,
  ctx: CompanyContext,
  id: string,
  lock = false,
): Promise<ClientRow | undefined> {
  const query = q
    .select()
    .from(clients)
    .where(and(eq(clients.id, id), eq(clients.companyId, ctx.companyId)));
  const [row] = lock ? await query.for('update') : await query;
  return row;
}

export async function findClientByCui(q: DbOrTx, ctx: CompanyContext, cui: string): Promise<ClientRow | undefined> {
  const [row] = await q
    .select()
    .from(clients)
    .where(and(eq(clients.companyId, ctx.companyId), eq(clients.cui, cui)));
  return row;
}

export interface ClientSearch {
  q?: string | undefined;
  type?: ClientRow['clientType'] | undefined;
  includeArchived: boolean;
}

/**
 * Active clients ordered by name. `text` (already normalised by the caller) is matched as a literal
 * name fragment; when it is a bare number (optionally RO-prefixed) it is also matched as a CUI prefix.
 */
export async function searchClients(q: DbOrTx, ctx: CompanyContext, search: ClientSearch, text: string): Promise<ClientRow[]> {
  const conditions: SQL[] = [eq(clients.companyId, ctx.companyId)];
  if (!search.includeArchived) conditions.push(isNull(clients.archivedAt));
  if (search.type !== undefined) conditions.push(eq(clients.clientType, search.type));
  if (text !== '') {
    const nameMatch = sql`${clients.name} ilike ${`%${escapeLike(text)}%`} escape '\\'`;
    const digits = /^(RO\s*)?\d+$/i.test(text) ? text.replace(/\D/g, '') : '';
    const match = digits === '' ? nameMatch : or(nameMatch, sql`${clients.cui} like ${`${digits}%`}`);
    if (match) conditions.push(match);
  }
  return q
    .select()
    .from(clients)
    .where(and(...conditions))
    .orderBy(asc(clients.name), asc(clients.id))
    .limit(SEARCH_LIMIT);
}
