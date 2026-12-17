import { HealthResponse } from '@bh/contracts/health';
import { todayBucharest } from '@bh/fiscal/dates';

// Proves that tsx resolves the workspace subpath exports at runtime (no build step).
const today = todayBucharest(new Date('2026-12-31T22:30:00Z'));
const parsed = HealthResponse.parse({ status: 'ok', today });
console.log(`smoke ok ${parsed.today}`);
