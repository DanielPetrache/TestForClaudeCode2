import type { AnafLookupPort } from './port';

declare module '../../platform/deps' {
  interface AppDeps {
    /** Replaces the HTTP adapter (tests inject a fake; production leaves it unset). */
    anafLookup?: AnafLookupPort;
  }
}

export {};
