import type { AnafCompanyProposal, AnafWarning } from './port';

export type MappedAnaf =
  | { company: AnafCompanyProposal; warnings: AnafWarning[]; raw: unknown; checkedAt: string }
  | { invalid: true };

// RED stub: replaced by the real mapper in the GREEN commit.
export function mapAnafFound(_found0: unknown, _now: Date): MappedAnaf {
  throw new Error('not implemented');
}
