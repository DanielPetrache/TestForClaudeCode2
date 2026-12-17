import { describe, expect, it } from 'vitest';
import { createHttpAnafLookup } from '../src/modules/anaf/http-adapter';

// Opt-in smoke test against the real ANAF service: ANAF_LIVE=1 pnpm --filter @bh/api test anaf-live
// It sends only the public company CUI 14399840 and is skipped in every normal run.
const LIVE = process.env.ANAF_LIVE === '1';
const URL_V9 = process.env.ANAF_LOOKUP_URL ?? 'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';

describe.skipIf(!LIVE)('ANAF live lookup (opt-in)', () => {
  it('finds 14399840 in Bucharest', async () => {
    const port = createHttpAnafLookup({ url: URL_V9 });
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Bucharest',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const result = await port.lookup('14399840', today);
    expect(result.status).toBe('found');
    if (result.status !== 'found') return;
    expect(result.company.address.countyCode).toBe('B');
  }, 20000);
});
