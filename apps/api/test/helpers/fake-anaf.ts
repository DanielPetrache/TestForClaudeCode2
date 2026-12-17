import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mapAnafFound } from '../../src/modules/anaf/mapper';
import type { AnafLookupPort, AnafLookupResult } from '../../src/modules/anaf/port';

export interface FakeAnafLookup extends AnafLookupPort {
  /** Every cui the fake was asked about, in order. */
  calls: string[];
  /** The same calls with the date argument. */
  lookups: Array<{ cui: string; onDate: string }>;
}

/** In-memory ANAF port: returns results[cui] or not_found, and records every call. Never touches the network. */
export function createFakeAnafLookup(results: Record<string, AnafLookupResult>): FakeAnafLookup {
  const calls: string[] = [];
  const lookups: Array<{ cui: string; onDate: string }> = [];
  return {
    calls,
    lookups,
    async lookup(cui, onDate) {
      calls.push(cui);
      lookups.push({ cui, onDate });
      return results[cui] ?? { status: 'not_found' };
    },
  };
}

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'anaf');

/** A `found` result built from a recorded ANAF fixture (apps/api/test/fixtures/anaf/<name>) through the real mapper. */
export function foundFromFixture(name: string, now: Date = new Date('2026-12-17T10:00:00.000Z')): Extract<AnafLookupResult, { status: 'found' }> {
  const wrapper = JSON.parse(readFileSync(join(FIXTURE_DIR, name), 'utf8')) as { body: { found?: unknown[] } };
  const first = wrapper.body.found?.[0];
  const mapped = mapAnafFound(first, now);
  if ('invalid' in mapped) throw new Error(`fixture ${name} did not map`);
  return { status: 'found', company: mapped.company, warnings: mapped.warnings, raw: mapped.raw, checkedAt: mapped.checkedAt };
}
