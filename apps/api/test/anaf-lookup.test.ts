import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidCui } from '@bh/fiscal/cui';
import { describe, expect, it, vi } from 'vitest';
import { createLookupCache } from '../src/modules/anaf/cache';
import { createHttpAnafLookup } from '../src/modules/anaf/http-adapter';
import type { AnafLookupResult } from '../src/modules/anaf/port';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'anaf');
const URL_V9 = 'https://anaf.example.test/api/PlatitorTvaRest/v9/tva';
const DATE = '2026-12-15';
const BUCURESTI = '14399840';

interface Wrapper {
  httpStatus: number;
  body: { found?: Array<Record<string, Record<string, unknown>>>; notFound?: unknown[] };
}
const loadWrapper = (name: string): Wrapper => JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as Wrapper;
const bucharestBody = (): Wrapper['body'] => loadWrapper('found-14399840-bucuresti.json').body;

const respond = (status: number, body: unknown): Response =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

/** Deterministic clock: sleep advances time instead of waiting. */
function makeClock(start = 1_000_000) {
  let t = start;
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
    },
    advance(ms: number) {
      t += ms;
    },
  };
}

/** The first `count` CUIs above 1,000,000 whose check digit is valid. */
function validCuis(count: number): string[] {
  const out: string[] = [];
  for (let n = 1_000_000; out.length < count; n++) if (isValidCui(String(n))) out.push(String(n));
  return out;
}

function setup(handler: (url: string | URL | Request, init?: RequestInit) => Promise<Response> | Response, extra = {}) {
  const clock = makeClock();
  const calls: Array<{ at: number; url: string; init: RequestInit | undefined }> = [];
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ at: clock.now(), url: String(url), init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  const port = createHttpAnafLookup({ url: URL_V9, fetchImpl, now: clock.now, sleep: clock.sleep, ...extra });
  return { port, calls, clock, fetchImpl };
}

describe('createHttpAnafLookup - request and success', () => {
  it('POSTs a JSON array with the cui as a number and maps a 200 to found', async () => {
    const { port, calls, clock } = setup(() => respond(200, bucharestBody()));
    const result = await port.lookup(BUCURESTI, DATE);
    expect(result.status).toBe('found');
    if (result.status !== 'found') throw new Error('unreachable');
    expect(result.company.cui).toBe(BUCURESTI);
    expect(result.company.address.countyCode).toBe('B');
    expect(result.checkedAt).toBe(new Date(clock.now()).toISOString());
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(URL_V9);
    expect(call.init?.method).toBe('POST');
    expect((call.init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(call.init?.body).toBe(`[{"cui":14399840,"data":"${DATE}"}]`);
    expect(call.init?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('createHttpAnafLookup - status mapping', () => {
  const NOT_FOUND_CUI = validCuis(1)[0]!;

  it('maps HTTP 404 with a notFound body to not_found', async () => {
    const body = { found: [], notFound: [Number(NOT_FOUND_CUI)] };
    const { port } = setup(() => respond(404, body));
    expect(await port.lookup(NOT_FOUND_CUI, DATE)).toEqual({ status: 'not_found' });
  });

  it('maps the recorded 404 fixture body to not_found', async () => {
    const recorded = loadWrapper('not-found-99999999.json');
    expect(recorded.httpStatus).toBe(404);
    const { port } = setup(() => respond(recorded.httpStatus, recorded.body));
    expect(await port.lookup(NOT_FOUND_CUI, DATE)).toEqual({ status: 'not_found' });
  });

  it('maps HTTP 404 with an HTML body to unavailable http_error', async () => {
    const { port } = setup(() => respond(404, '<html><body>Not Found</body></html>'));
    expect(await port.lookup(NOT_FOUND_CUI, DATE)).toEqual({ status: 'unavailable', reason: 'http_error' });
  });

  it('maps HTTP 400 to invalid_input', async () => {
    const recorded = loadWrapper('bad-request.json');
    const { port } = setup(() => respond(recorded.httpStatus, recorded.body));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'invalid_input' });
  });

  it.each([500, 503, 429])('maps HTTP %i to unavailable http_error', async (status) => {
    const { port } = setup(() => respond(status, 'down'));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'http_error' });
  });

  it('maps a fetch rejection with a TypeError to unavailable network', async () => {
    const { port } = setup(() => Promise.reject(new TypeError('fetch failed')));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'network' });
  });

  it('maps a fetch that never settles to unavailable timeout after timeoutMs', async () => {
    const { port } = setup(() => new Promise<Response>(() => {}), { timeoutMs: 50 });
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'timeout' });
  });

  it('maps a fetch rejected with an AbortError to unavailable timeout', async () => {
    const { port } = setup(() => Promise.reject(new DOMException('aborted', 'AbortError')));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'timeout' });
  });
});

describe('createHttpAnafLookup - invalid 200 responses', () => {
  it('maps a non-JSON body to invalid_response', async () => {
    const { port } = setup(() => respond(200, 'not json at all'));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'invalid_response' });
  });

  it('maps an empty found array to invalid_response', async () => {
    const { port } = setup(() => respond(200, { found: [], notFound: [] }));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'invalid_response' });
  });

  it('maps a found element for a different cui to invalid_response (echo check)', async () => {
    const body = bucharestBody();
    body.found![0]!.date_generale!.cui = 5022670;
    const { port } = setup(() => respond(200, body));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'invalid_response' });
  });

  it('maps a body over 262144 bytes to invalid_response', async () => {
    const { port } = setup(() => respond(200, 'x'.repeat(262_145)));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'invalid_response' });
  });

  it('maps a response whose field is over its cap to invalid_response', async () => {
    const body = bucharestBody();
    body.found![0]!.date_generale!.denumire = 'A'.repeat(201);
    const { port } = setup(() => respond(200, body));
    expect(await port.lookup(BUCURESTI, DATE)).toEqual({ status: 'unavailable', reason: 'invalid_response' });
  });
});

describe('createHttpAnafLookup - input guard', () => {
  it.each(['14399841', '1850101123456', 'abc', '', '1'])('sends no request for %j', async (cui) => {
    const { port, fetchImpl } = setup(() => respond(200, bucharestBody()));
    expect(await port.lookup(cui, DATE)).toEqual({ status: 'invalid_input' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('sends no request for a malformed date', async () => {
    const { port, fetchImpl } = setup(() => respond(200, bucharestBody()));
    expect(await port.lookup(BUCURESTI, '15.12.2026')).toEqual({ status: 'invalid_input' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('createHttpAnafLookup - throttle', () => {
  it('starts the second fetch at least 1100 ms after the first', async () => {
    const [a, b] = validCuis(2) as [string, string];
    const { port, calls } = setup((_url, init) => {
      const cui = String((JSON.parse(String(init?.body)) as Array<{ cui: number }>)[0]!.cui);
      const body = bucharestBody();
      body.found![0]!.date_generale!.cui = Number(cui);
      return respond(200, body);
    });
    const results = await Promise.all([port.lookup(a, DATE), port.lookup(b, DATE)]);
    expect(results.map((r) => r.status)).toEqual(['found', 'found']);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.at - calls[0]!.at).toBeGreaterThanOrEqual(1100);
  });

  it('refuses callers beyond the queue cap with unavailable busy, without waiting', async () => {
    const cuis = validCuis(8);
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { port, fetchImpl } = setup(async (_url, init) => {
      await gate;
      const cui = (JSON.parse(String(init?.body)) as Array<{ cui: number }>)[0]!.cui;
      const body = bucharestBody();
      body.found![0]!.date_generale!.cui = cui;
      return respond(200, body);
    });
    // One running plus five waiting is the limit (maxQueue 5); the next two are refused at once.
    const accepted = cuis.slice(0, 6).map((c) => port.lookup(c, DATE));
    const refused = await Promise.all([port.lookup(cuis[6]!, DATE), port.lookup(cuis[7]!, DATE)]);
    expect(refused).toEqual([
      { status: 'unavailable', reason: 'busy' },
      { status: 'unavailable', reason: 'busy' },
    ]);
    release();
    const done = await Promise.all(accepted);
    expect(done.map((r) => r.status)).toEqual(Array(6).fill('found'));
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(6);
  });
});

describe('createHttpAnafLookup - positive cache', () => {
  it('serves the same cui and date from the cache within 10 minutes', async () => {
    const { port, fetchImpl, clock } = setup(() => respond(200, bucharestBody()));
    const first = await port.lookup(BUCURESTI, DATE);
    clock.advance(9 * 60_000);
    const second = await port.lookup(BUCURESTI, DATE);
    expect(first.status).toBe('found');
    expect(second).toEqual(first);
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(1);
  });

  it('fetches again after 10 minutes of injected time', async () => {
    const { port, fetchImpl, clock } = setup(() => respond(200, bucharestBody()));
    await port.lookup(BUCURESTI, DATE);
    clock.advance(10 * 60_000 + 1);
    await port.lookup(BUCURESTI, DATE);
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(2);
  });

  it('keys by date: another date is a new request', async () => {
    const { port, fetchImpl } = setup(() => respond(200, bucharestBody()));
    await port.lookup(BUCURESTI, DATE);
    await port.lookup(BUCURESTI, '2026-12-16');
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(2);
  });

  it('never caches not_found', async () => {
    const cui = validCuis(1)[0]!;
    const { port, fetchImpl } = setup(() => respond(404, { found: [], notFound: [Number(cui)] }));
    await port.lookup(cui, DATE);
    await port.lookup(cui, DATE);
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(2);
  });

  it('never caches unavailable', async () => {
    const { port, fetchImpl } = setup(() => respond(503, 'down'));
    await port.lookup(BUCURESTI, DATE);
    await port.lookup(BUCURESTI, DATE);
    expect(vi.mocked(fetchImpl)).toHaveBeenCalledTimes(2);
  });
});

describe('createLookupCache', () => {
  const found = (n: number): Extract<AnafLookupResult, { status: 'found' }> => ({
    status: 'found',
    company: { cui: String(n) } as never,
    warnings: [],
    raw: null,
    checkedAt: 'x',
  });

  it('evicts the oldest entry when full', () => {
    const cache = createLookupCache({ maxEntries: 2, now: () => 0 });
    cache.set('11', DATE, found(11));
    cache.set('22', DATE, found(22));
    cache.set('33', DATE, found(33));
    expect(cache.get('11', DATE)).toBeUndefined();
    expect(cache.get('22', DATE)?.company.cui).toBe('22');
    expect(cache.get('33', DATE)?.company.cui).toBe('33');
  });

  it('expires an entry once ttlMs has passed', () => {
    let t = 0;
    const cache = createLookupCache({ ttlMs: 1000, now: () => t });
    cache.set('11', DATE, found(11));
    t = 999;
    expect(cache.get('11', DATE)).toBeDefined();
    t = 1000;
    expect(cache.get('11', DATE)).toBeUndefined();
  });
});

describe('createHttpAnafLookup - construction', () => {
  it('throws for a non-https URL', () => {
    expect(() => createHttpAnafLookup({ url: 'http://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva' })).toThrow(/https/);
  });

  it('throws for an unparseable URL', () => {
    expect(() => createHttpAnafLookup({ url: 'not a url' })).toThrow(/https/);
  });

  it('logs only cui, status, reason and duration, never the body', async () => {
    const lines: Array<Record<string, unknown>> = [];
    const { port } = setup(() => respond(200, bucharestBody()), { logger: { info: (obj: Record<string, unknown>) => lines.push(obj) } });
    await port.lookup(BUCURESTI, DATE);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(Object.keys(line).sort().every((k) => ['cui', 'status', 'reason', 'ms'].includes(k))).toBe(true);
      expect(JSON.stringify(line)).not.toContain('DANTE');
    }
  });
});
