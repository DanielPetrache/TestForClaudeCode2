// One-off recorder for the ANAF v9 fixtures used by the offline test suite.
// Run: pnpm --filter @bh/api exec tsx scripts/capture-anaf-fixtures.ts
//
// Only three public company CUIs, one unknown CUI and one malformed body are ever sent. No personal
// identifier (CNP, individual or foreign client) is sent by this script or by the application.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_V9 = process.env.ANAF_LOOKUP_URL ?? 'https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva';
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures', 'anaf');
const MIN_GAP_MS = 1100;

interface Capture {
  file: string;
  payload: unknown;
}

const today = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const captures: Capture[] = [
  { file: 'found-14399840-bucuresti.json', payload: [{ cui: 14399840, data: today }] },
  { file: 'found-5022670-cluj.json', payload: [{ cui: 5022670, data: today }] },
  { file: 'found-2816464-bacau.json', payload: [{ cui: 2816464, data: today }] },
  { file: 'not-found-99999999.json', payload: [{ cui: 99999999, data: today }] },
  { file: 'bad-request.json', payload: [{ cui: 'abc', data: today }] },
];

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  for (const [index, capture] of captures.entries()) {
    if (index > 0) await sleep(MIN_GAP_MS);
    const res = await fetch(URL_V9, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(capture.payload),
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = { unparsed: text.slice(0, 2000) };
    }
    const wrapper = { capturedAt: new Date().toISOString(), httpStatus: res.status, body };
    await writeFile(join(OUT_DIR, capture.file), `${JSON.stringify(wrapper, null, 2)}\n`, 'utf8');
    console.log(`${capture.file}: HTTP ${res.status}`);
  }
}

main().catch((err: unknown) => {
  console.error('capture failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
