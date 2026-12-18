import type { Db } from '../../db/client';
import type { CompanyContext } from '../../platform/auth/context';

// RED stub: the real service replaces this in the GREEN commit.
export function createSeries(
  _db: Db,
  _ctx: CompanyContext,
  _input: { documentType: 'invoice' | 'proforma'; prefix: string; padWidth: number; lastIssuedNumber: number },
  _now: Date,
  _requestId?: string,
): Promise<{ id: string; prefix: string }> {
  return Promise.reject(new Error('not implemented'));
}
