import type { AnafDiffFields } from '@bh/contracts/clients';
import { todayBucharest } from '@bh/fiscal/dates';
import type { AppDeps } from '../../platform/deps';
import { getAnafLookup, type AnafCompanyProposal, type AnafLookupResult } from '../anaf';
import type { ClientRow } from './repo';

export type AnafFound = Extract<AnafLookupResult, { status: 'found' }>;
type AnafLogger = Parameters<typeof getAnafLookup>[1];

/**
 * Asks ANAF about a Romanian company's CUI. Callers run it BEFORE opening a write transaction (no
 * ANAF call inside a transaction). The type check comes first, so an individual's or a foreign
 * client's identifier can never reach the port.
 */
export function lookupAnaf(
  deps: AppDeps,
  client: { clientType: ClientRow['clientType']; cui: string | null },
  log?: AnafLogger,
): Promise<AnafLookupResult> {
  if (client.clientType !== 'ro_company' || client.cui === null) {
    throw new Error('ANAF verification applies to Romanian companies only');
  }
  return getAnafLookup(deps, log).lookup(client.cui, todayBucharest(deps.now()));
}

/** The found result or null when ANAF could not confirm the CUI (not found, invalid, unavailable). */
export async function verifyAgainstAnaf(
  deps: AppDeps,
  client: { clientType: ClientRow['clientType']; cui: string | null },
  log?: AnafLogger,
): Promise<AnafFound | null> {
  const result = await lookupAnaf(deps, client, log);
  return result.status === 'found' ? result : null;
}

/** The compared fields of a stored client. */
export function rowComparable(row: ClientRow): AnafDiffFields {
  return {
    name: row.name,
    registrationNumber: row.registrationNumber,
    vatPayer: row.vatPayer,
    countyCode: row.countyCode,
    sector: row.sector,
    city: row.city,
    street: row.street,
    streetNumber: row.streetNumber,
    addressDetails: row.addressDetails,
    postalCode: row.postalCode,
  };
}

/** The compared fields of an ANAF proposal. */
export function proposalComparable(company: AnafCompanyProposal): AnafDiffFields {
  return {
    name: company.name,
    registrationNumber: company.registrationNumber,
    vatPayer: company.vatPayer,
    countyCode: company.address.countyCode,
    sector: company.address.sector,
    city: company.address.city,
    street: company.address.street,
    streetNumber: company.address.streetNumber,
    addressDetails: company.address.addressDetails,
    postalCode: company.address.postalCode,
  };
}
