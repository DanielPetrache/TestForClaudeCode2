import type { AnafLookupResult } from './port';

export type FoundLookup = Extract<AnafLookupResult, { status: 'found' }>;

export interface LookupCache {
  get(cui: string, onDate: string): FoundLookup | undefined;
  set(cui: string, onDate: string, result: FoundLookup): void;
}

export interface LookupCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

// RED stub: replaced by the real cache in the GREEN commit.
export function createLookupCache(_options: LookupCacheOptions = {}): LookupCache {
  throw new Error('not implemented');
}
