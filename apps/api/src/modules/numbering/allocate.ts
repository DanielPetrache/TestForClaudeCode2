import type { DbTx } from '../../db/client';
import type { CompanyContext } from '../../platform/auth/context';

export interface AllocatedNumber {
  number: number;
  formatted: string;
  prefix: string;
}

// RED stub: the real allocator replaces this in the GREEN commit.
export function allocateNumber(_tx: DbTx, _ctx: CompanyContext, _seriesId: string): Promise<AllocatedNumber> {
  return Promise.reject(new Error('not implemented'));
}
