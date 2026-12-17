import type { AppDeps } from '../../platform/deps';
import './deps';
import { createLookupCache } from './cache';
import { createHttpAnafLookup } from './http-adapter';
import type { AnafLookupPort } from './port';

export type { AnafCompanyProposal, AnafLookupPort, AnafLookupResult, AnafWarning } from './port';

// One adapter per deps object, so its throttle and positive cache are process-wide.
const adapters = new WeakMap<AppDeps, AnafLookupPort>();

/**
 * The ANAF lookup port for this app: the injected fake in tests, otherwise one memoised HTTP adapter
 * built from config.anafLookupUrl. Call it outside any database transaction.
 */
export function getAnafLookup(
  deps: AppDeps,
  logger?: { info(obj: Record<string, unknown>, msg?: string): void },
): AnafLookupPort {
  if (deps.anafLookup) return deps.anafLookup;
  let adapter = adapters.get(deps);
  if (!adapter) {
    const now = () => deps.now().getTime();
    adapter = createHttpAnafLookup({
      url: deps.config.anafLookupUrl,
      now,
      cache: createLookupCache({ now }),
      ...(logger ? { logger } : {}),
    });
    adapters.set(deps, adapter);
  }
  return adapter;
}
