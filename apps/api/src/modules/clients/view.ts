import type { Client, ClientWarning } from '@bh/contracts/clients';
import { decryptField } from '../../platform/crypto/field-encryption';
import type { ClientRow } from './repo';

/** The AAD that binds a CNP ciphertext to its client row. */
export const cnpAad = (clientId: string): string => `client:${clientId}:cnp`;

/** Nine asterisks plus the last four digits of a 13-digit CNP. */
export function maskCnp(cnp: string): string {
  return `${'*'.repeat(9)}${cnp.slice(-4)}`;
}

/** Warnings derivable from the stored row alone (no ANAF call). */
export function storedWarnings(row: ClientRow): ClientWarning[] {
  const warnings: ClientWarning[] = [];
  if (row.clientType === 'ro_company' && row.anafVerifiedAt === null) warnings.push('not_verified_at_anaf');
  if (row.anafInactive === true) warnings.push('anaf_inactive');
  return warnings;
}

const iso = (value: Date | null): string | null => (value === null ? null : value.toISOString());

/**
 * Builds the API view. The CNP is decrypted in memory only to build the mask; the full value never
 * leaves this function. `extra` adds warnings the caller computed (for example differs_from_anaf).
 */
export function toClientView(row: ClientRow, key: Buffer, extra: readonly ClientWarning[] = []): Client {
  const hasCnp = row.cnpEncrypted !== null;
  const cnpMasked = row.cnpEncrypted === null ? null : maskCnp(decryptField(key, row.cnpEncrypted, cnpAad(row.id)));
  return {
    id: row.id,
    clientType: row.clientType as Client['clientType'],
    name: row.name,
    cui: row.cui,
    hasCnp,
    cnpMasked,
    vatPayer: row.vatPayer,
    vatPayerCheckedAt: iso(row.vatPayerCheckedAt),
    registrationNumber: row.registrationNumber,
    address: {
      country: row.country,
      countyCode: row.countyCode,
      sector: row.sector,
      city: row.city,
      street: row.street,
      streetNumber: row.streetNumber,
      addressDetails: row.addressDetails,
      postalCode: row.postalCode,
    },
    foreignTaxId: row.foreignTaxId,
    email: row.email,
    phone: row.phone,
    anafVerifiedAt: iso(row.anafVerifiedAt),
    archivedAt: iso(row.archivedAt),
    warnings: [...new Set([...storedWarnings(row), ...extra])],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
