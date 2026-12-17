import type { LookupCache } from './cache';
import type { AnafLookupPort } from './port';

export interface HttpAnafLookupOptions {
  url: string;
  fetchImpl?: typeof fetch;
  /** Clock in epoch milliseconds (injectable). */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  minIntervalMs?: number;
  timeoutMs?: number;
  maxQueue?: number;
  cache?: LookupCache;
  logger?: { info(obj: Record<string, unknown>, msg?: string): void };
}

// RED stub: replaced by the real adapter in the GREEN commit.
export function createHttpAnafLookup(_options: HttpAnafLookupOptions): AnafLookupPort {
  throw new Error('not implemented');
}
