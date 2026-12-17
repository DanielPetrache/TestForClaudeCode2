import type { AnafLookupResult } from './port';

export type FoundLookup = Extract<AnafLookupResult, { status: 'found' }>;

export interface LookupCache {
  get(cui: string, onDate: string): FoundLookup | undefined;
  set(cui: string, onDate: string, result: FoundLookup): void;
}

export interface LookupCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
  /** Clock in epoch milliseconds (injectable). */
  now?: () => number;
}

interface Entry {
  storedAt: number;
  result: FoundLookup;
}

/**
 * Positive-only lookup cache keyed by CUI plus date. Only `found` results are ever stored, so a
 * not_found or an outage is always retried. The oldest entry is evicted when the cache is full.
 */
export function createLookupCache(options: LookupCacheOptions = {}): LookupCache {
  const ttlMs = options.ttlMs ?? 600_000;
  const maxEntries = options.maxEntries ?? 200;
  const now = options.now ?? Date.now;
  // A Map iterates in insertion order, so the first key is always the oldest entry.
  const entries = new Map<string, Entry>();
  const keyOf = (cui: string, onDate: string): string => `${cui}|${onDate}`;

  return {
    get(cui, onDate) {
      const key = keyOf(cui, onDate);
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (now() - entry.storedAt >= ttlMs) {
        entries.delete(key);
        return undefined;
      }
      return entry.result;
    },
    set(cui, onDate, result) {
      const key = keyOf(cui, onDate);
      entries.delete(key);
      while (entries.size >= maxEntries) {
        const oldest = entries.keys().next();
        if (oldest.done) break;
        entries.delete(oldest.value);
      }
      entries.set(key, { storedAt: now(), result });
    },
  };
}
