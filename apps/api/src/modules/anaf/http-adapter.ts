import { isValidCui } from '@bh/fiscal/cui';
import { isIsoDate } from '@bh/fiscal/dates';
import { createLookupCache, type LookupCache } from './cache';
import { mapAnafFound } from './mapper';
import type { AnafLookupPort, AnafLookupResult } from './port';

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
  /** Receives {cui, status, reason, ms} only; the response body is never logged. */
  logger?: { info(obj: Record<string, unknown>, msg?: string): void };
}

const MAX_BODY_BYTES = 262_144;

const unavailable = (reason: Extract<AnafLookupResult, { status: 'unavailable' }>['reason']): AnafLookupResult => ({
  status: 'unavailable',
  reason,
});

/** Reads a response body as text, refusing anything over the cap (null). */
async function readCapped(res: Response, maxBytes: number): Promise<string | null> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!res.body) {
    const whole = await res.text();
    return Buffer.byteLength(whole, 'utf8') > maxBytes ? null : whole;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Does the found element describe the CUI that was asked for? (echo check, T-1-26) */
function echoesCui(element: unknown, cui: string): boolean {
  if (typeof element !== 'object' || element === null) return false;
  const general = (element as { date_generale?: unknown }).date_generale;
  if (typeof general !== 'object' || general === null) return false;
  const value = (general as { cui?: unknown }).cui;
  return (typeof value === 'number' || typeof value === 'string') && String(value).trim() === cui;
}

/**
 * ANAF public VAT-payer lookup (v9) over native fetch. Calls are serialised at least `minIntervalMs`
 * apart (ANAF allows one request per second and penalises overload), bounded by a queue cap, an 8 s
 * timeout and a 256 KB body cap. Only `found` results are cached. The adapter never throws.
 */
export function createHttpAnafLookup(options: HttpAnafLookupOptions): AnafLookupPort {
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(options.url);
  } catch {
    parsedUrl = null;
  }
  if (parsedUrl?.protocol !== 'https:') {
    throw new Error('ANAF lookup URL must be an https: URL');
  }

  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const minIntervalMs = options.minIntervalMs ?? 1100;
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxQueue = options.maxQueue ?? 5;
  const cache = options.cache ?? createLookupCache({ now });
  const logger = options.logger;

  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = Number.NEGATIVE_INFINITY;
  // Accepted callers that have not finished: the one running plus those waiting behind it.
  let pending = 0;

  async function request(cui: string, onDate: string): Promise<AnafLookupResult> {
    const signal = AbortSignal.timeout(timeoutMs);
    // Race the whole exchange against the abort signal so a hung socket or body never outlives the timeout.
    const aborted = new Promise<never>((_resolve, reject) => {
      const onAbort = () => reject(signal.reason ?? new DOMException('timeout', 'TimeoutError'));
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    });
    aborted.catch(() => undefined);

    const exchange = async (): Promise<AnafLookupResult> => {
      const res = await fetchImpl(options.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify([{ cui: Number(cui), data: onDate }]),
        signal,
      });
      if (res.status === 400) {
        await res.body?.cancel().catch(() => undefined);
        return { status: 'invalid_input' };
      }
      if (res.status !== 200 && res.status !== 404) {
        await res.body?.cancel().catch(() => undefined);
        return unavailable('http_error');
      }
      const text = await readCapped(res, MAX_BODY_BYTES);
      if (res.status === 404) {
        if (text === null) return unavailable('http_error');
        const parsed = parseJson(text);
        const notFound = parsed.ok && typeof parsed.value === 'object' && parsed.value !== null
          ? (parsed.value as { notFound?: unknown }).notFound
          : undefined;
        return Array.isArray(notFound) ? { status: 'not_found' } : unavailable('http_error');
      }
      if (text === null) return unavailable('invalid_response');
      const parsed = parseJson(text);
      if (!parsed.ok || typeof parsed.value !== 'object' || parsed.value === null) return unavailable('invalid_response');
      const foundList = (parsed.value as { found?: unknown }).found;
      if (!Array.isArray(foundList)) return unavailable('invalid_response');
      const element = foundList.find((candidate: unknown) => echoesCui(candidate, cui));
      if (element === undefined) return unavailable('invalid_response');
      const mapped = mapAnafFound(element, new Date(now()));
      if ('invalid' in mapped) return unavailable('invalid_response');
      return { status: 'found', company: mapped.company, warnings: mapped.warnings, raw: mapped.raw, checkedAt: mapped.checkedAt };
    };

    try {
      return await Promise.race([exchange(), aborted]);
    } catch (err) {
      const name = err instanceof Error || err instanceof DOMException ? err.name : '';
      return unavailable(name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network');
    }
  }

  function report(cui: string, result: AnafLookupResult, startedAt: number): void {
    logger?.info(
      {
        cui,
        status: result.status,
        ...(result.status === 'unavailable' ? { reason: result.reason } : {}),
        ms: now() - startedAt,
      },
      'anaf lookup',
    );
  }

  return {
    async lookup(cui, onDate) {
      // Defence in depth: only a check-digit-valid 2-10 digit CUI ever leaves the API (T-1-29).
      if (!/^\d{2,10}$/.test(cui) || !isValidCui(cui) || !isIsoDate(onDate)) return { status: 'invalid_input' };

      const hit = cache.get(cui, onDate);
      if (hit) return hit;

      if (pending > maxQueue) return unavailable('busy');
      pending++;
      const run = tail.then(async (): Promise<AnafLookupResult> => {
        try {
          // Another caller may have fetched the same CUI while this one waited its turn.
          const filled = cache.get(cui, onDate);
          if (filled) return filled;
          const wait = lastStart + minIntervalMs - now();
          if (wait > 0) await sleep(wait);
          lastStart = now();
          const startedAt = lastStart;
          const result = await request(cui, onDate);
          if (result.status === 'found') cache.set(cui, onDate, result);
          report(cui, result, startedAt);
          return result;
        } finally {
          pending--;
        }
      });
      tail = run.catch(() => undefined);
      return run.catch(() => unavailable('network'));
    },
  };
}
