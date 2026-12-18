import { randomUUID } from 'node:crypto';
import {
  ForeignAddress,
  type AnafDiffResponse,
  type Client,
  type ClientWarning,
  type ClientListQuery,
  type CreateClientRequest,
  type PatchClientRequest,
} from '@bh/contracts/clients';
import { CompanyAddress } from '@bh/contracts/company';
import { isValidCnpFormat } from '@bh/fiscal/cnp';
import { diffClient } from '@bh/fiscal/client-diff';
import { isValidCui, normalizeCui } from '@bh/fiscal/cui';
import { normalizeRoText } from '@bh/fiscal/ro-text';
import { and, eq } from 'drizzle-orm';
import type { DbOrTx } from '../../db/client';
import { clients } from '../../db/schema/clients';
import { pickFields, recordAudit } from '../../platform/audit/record';
import type { CompanyContext } from '../../platform/auth/context';
import { encryptField } from '../../platform/crypto/field-encryption';
import type { AppDeps } from '../../platform/deps';
import { badRequest, conflict, notFound } from '../../platform/http/errors';
import type { getAnafLookup } from '../anaf';
import { isUniqueViolation } from '../company/vat-periods-service';
import {
  lookupAnaf,
  proposalComparable,
  rowComparable,
  verifyAgainstAnaf,
  type AnafFound,
} from './anaf-verify';
import { findClient, findClientByCui, searchClients, type ClientInsert, type ClientRow } from './repo';
import { cnpAad, toClientView } from './view';

// ---------------------------------------------------------------------------------------------
// Field model
// ---------------------------------------------------------------------------------------------

type ClientType = 'ro_company' | 'individual' | 'foreign';
type AnafLogger = Parameters<typeof getAnafLookup>[1];

/** Verification columns set from a found ANAF result the server obtained itself (D-02, D-03). */
function verificationColumns(found: AnafFound, now: Date) {
  return {
    anafVerifiedAt: now,
    vatPayerCheckedAt: now,
    anafSnapshot: found.raw,
    anafInactive: found.company.inactive,
  };
}

const NO_VERIFICATION = { anafVerifiedAt: null, vatPayerCheckedAt: null, anafSnapshot: null, anafInactive: null } as const;

/** differs_from_anaf: the saved values differ from the proposal in at least one compared field. */
function differsFromAnaf(row: ClientRow, found: AnafFound | null): ClientWarning[] {
  if (found === null) return [];
  return diffClient(rowComparable(row), proposalComparable(found.company)).length > 0 ? ['differs_from_anaf'] : [];
}

/** The editable, non-secret columns of a client, in their stored (normalised) form. */
interface Fields {
  name: string;
  cui: string | null;
  registrationNumber: string | null;
  vatPayer: boolean | null;
  foreignTaxId: string | null;
  country: string;
  countyCode: string | null;
  sector: number | null;
  city: string;
  street: string | null;
  streetNumber: string | null;
  addressDetails: string | null;
  postalCode: string | null;
  email: string | null;
  phone: string | null;
}

const ADDRESS_KEYS = ['country', 'countyCode', 'sector', 'city', 'street', 'streetNumber', 'addressDetails', 'postalCode'] as const;

/** Which patch fields fit which client type (everything else is a 400). */
const COMMON_PATCH_KEYS = ['name', ...ADDRESS_KEYS, 'email', 'phone'] as const;
const PATCH_KEYS: Record<ClientType, readonly string[]> = {
  ro_company: [...COMMON_PATCH_KEYS, 'cui', 'registrationNumber', 'vatPayer', 'anafVerified'],
  individual: [...COMMON_PATCH_KEYS, 'cnp'],
  foreign: [...COMMON_PATCH_KEYS, 'foreignTaxId'],
};

const text = (value: string | null | undefined): string | null => {
  if (value === undefined || value === null) return null;
  const normalised = normalizeRoText(value);
  return normalised === '' ? null : normalised;
};

function rowFields(row: ClientRow): Fields {
  return {
    name: row.name,
    cui: row.cui,
    registrationNumber: row.registrationNumber,
    vatPayer: row.vatPayer,
    foreignTaxId: row.foreignTaxId,
    country: row.country,
    countyCode: row.countyCode,
    sector: row.sector,
    city: row.city,
    street: row.street,
    streetNumber: row.streetNumber,
    addressDetails: row.addressDetails,
    postalCode: row.postalCode,
    email: row.email,
    phone: row.phone,
  };
}

function fieldError(path: string, message: string): never {
  throw badRequest('Request validation failed', [{ path: [path], message }]);
}

/** CUI as stored: normalised and check-digit verified, else a 400. */
function canonicalCui(raw: string): string {
  const cui = normalizeCui(raw);
  if (cui === null || !isValidCui(cui)) fieldError('cui', 'Expected a CUI of 2-10 digits with a valid check digit');
  return cui;
}

/** The CNP's format is checked here (RESEARCH A2: the checksum is not enforced). The value is never echoed. */
function checkedCnp(raw: string): string {
  if (!isValidCnpFormat(raw)) fieldError('cnp', 'Not a valid CNP format');
  return raw;
}

/**
 * Validates the whole address with the contract schema for the type (county/sector rule for Romanian
 * addresses, no county or sector for foreign ones) and returns the normalised address fields.
 */
function checkedAddress(type: ClientType, fields: Fields): Pick<Fields, (typeof ADDRESS_KEYS)[number]> {
  const candidate: Record<string, unknown> = {};
  for (const key of ADDRESS_KEYS) {
    const value = fields[key];
    if (value !== null) candidate[key] = value;
  }
  const schema = type === 'ro_company' || (type === 'individual' && fields.country === 'RO') ? CompanyAddress : ForeignAddress;
  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    throw badRequest(
      'Invalid address',
      parsed.error.issues.map((issue) => ({ path: ['address', ...issue.path.map(String)], message: issue.message })),
    );
  }
  const a = parsed.data as Record<string, unknown>;
  return {
    country: String(a.country),
    countyCode: typeof a.countyCode === 'string' ? a.countyCode : null,
    sector: typeof a.sector === 'number' ? a.sector : null,
    city: normalizeRoText(String(a.city)),
    street: text(a.street as string | undefined),
    streetNumber: text(a.streetNumber as string | undefined),
    addressDetails: text(a.addressDetails as string | undefined),
    postalCode: text(a.postalCode as string | undefined),
  };
}

// ---------------------------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------------------------

// The CNP never enters a payload (hasCnp only); recordAudit's forbidden-key check is the backstop.
const AUDIT_FIELDS = [
  'clientType',
  'name',
  'cui',
  'vatPayer',
  'registrationNumber',
  'country',
  'countyCode',
  'sector',
  'city',
  'street',
  'streetNumber',
  'addressDetails',
  'postalCode',
  'foreignTaxId',
  'email',
  'phone',
  'anafInactive',
] as const;

function auditView(row: ClientRow) {
  return {
    ...pickFields(row, AUDIT_FIELDS),
    hasCnp: row.cnpEncrypted !== null,
    anafVerifiedAt: row.anafVerifiedAt === null ? null : row.anafVerifiedAt.toISOString(),
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
  };
}

const actor = (ctx: CompanyContext) => ({ companyId: ctx.companyId, userId: ctx.userId });

// ---------------------------------------------------------------------------------------------
// Duplicate CUI (409)
// ---------------------------------------------------------------------------------------------

/** Thrown inside a transaction on a unique violation; mapped to a 409 after the transaction has rolled back. */
class DuplicateCui extends Error {
  constructor(readonly cui: string) {
    super('duplicate cui');
  }
}

/** The 409 for a taken CUI. Runs outside the aborted transaction (one follow-up SELECT). */
async function duplicateConflict(db: DbOrTx, ctx: CompanyContext, cui: string) {
  const existing = await findClientByCui(db, ctx, cui);
  return conflict(
    'A client with this CUI already exists',
    existing ? { existingClientId: existing.id, existingArchived: existing.archivedAt !== null } : undefined,
  );
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

export async function listClients(deps: AppDeps, ctx: CompanyContext, query: ClientListQuery): Promise<Client[]> {
  const rows = await searchClients(deps.db, ctx, query, query.q === undefined ? '' : normalizeRoText(query.q));
  return rows.map((row) => toClientView(row, deps.config.dataEncryptionKey));
}

export async function getClient(deps: AppDeps, ctx: CompanyContext, id: string): Promise<Client> {
  const row = await findClient(deps.db, ctx, id);
  if (!row) throw notFound('client');
  return toClientView(row, deps.config.dataEncryptionKey);
}

// ---------------------------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------------------------

function createFields(input: CreateClientRequest): { fields: Fields; cnp: string | null } {
  const base = { name: text(input.name) ?? '', email: text(input.email), phone: text(input.phone) };
  const address = input.address as Record<string, unknown>;
  const addressFields: Fields = {
    ...base,
    cui: null,
    registrationNumber: null,
    vatPayer: null,
    foreignTaxId: null,
    country: typeof address.country === 'string' ? address.country : 'RO',
    countyCode: typeof address.countyCode === 'string' ? address.countyCode : null,
    sector: typeof address.sector === 'number' ? address.sector : null,
    city: text(address.city as string) ?? '',
    street: text(address.street as string | undefined),
    streetNumber: text(address.streetNumber as string | undefined),
    addressDetails: text(address.addressDetails as string | undefined),
    postalCode: text(address.postalCode as string | undefined),
  };
  let cnp: string | null = null;
  switch (input.clientType) {
    case 'ro_company':
      addressFields.cui = canonicalCui(input.cui);
      addressFields.registrationNumber = text(input.registrationNumber);
      addressFields.vatPayer = input.vatPayer ?? null;
      break;
    case 'individual':
      cnp = input.cnp === undefined ? null : checkedCnp(input.cnp);
      break;
    case 'foreign':
      addressFields.foreignTaxId = text(input.foreignTaxId);
      break;
  }
  return { fields: { ...addressFields, ...checkedAddress(input.clientType, addressFields) }, cnp };
}

export async function createClient(
  deps: AppDeps,
  ctx: CompanyContext,
  input: CreateClientRequest,
  requestId?: string,
  log?: AnafLogger,
): Promise<Client> {
  const { fields, cnp } = createFields(input);
  // ANAF is asked before any transaction opens, and only for a Romanian company that asked for it.
  const found =
    input.clientType === 'ro_company' && input.anafVerified === true
      ? await verifyAgainstAnaf(deps, { clientType: 'ro_company', cui: fields.cui }, log)
      : null;
  const now = deps.now();
  const id = randomUUID();
  const values: ClientInsert = {
    id,
    companyId: ctx.companyId,
    clientType: input.clientType,
    ...fields,
    cnpEncrypted: cnp === null ? null : encryptField(deps.config.dataEncryptionKey, cnp, cnpAad(id)),
    ...(found === null ? {} : verificationColumns(found, now)),
    createdAt: now,
    updatedAt: now,
  };

  try {
    const row = await deps.db.transaction(async (tx) => {
      let inserted: ClientRow | undefined;
      try {
        [inserted] = await tx.insert(clients).values(values).returning();
      } catch (err) {
        if (isUniqueViolation(err) && fields.cui !== null) throw new DuplicateCui(fields.cui);
        throw err;
      }
      if (!inserted) throw new Error('insert returned no row');
      await recordAudit(
        tx,
        actor(ctx),
        { action: 'client.created', entityType: 'client', entityId: id, payload: { after: auditView(inserted) } },
        requestId,
      );
      return inserted;
    });
    return toClientView(row, deps.config.dataEncryptionKey, differsFromAnaf(row, found));
  } catch (err) {
    if (err instanceof DuplicateCui) throw await duplicateConflict(deps.db, ctx, err.cui);
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// Patch
// ---------------------------------------------------------------------------------------------

type PatchChanges = Partial<Fields>;

/** Maps the patch body to normalised column changes; only keys present in the body appear. */
function patchChanges(type: ClientType, input: PatchClientRequest): { changes: PatchChanges; cnp: string | null | undefined } {
  const allowed = PATCH_KEYS[type];
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) fieldError(key, `Not allowed for a client of type ${type}`);
  }
  if (input.anafVerified === true && type !== 'ro_company') {
    fieldError('anafVerified', 'ANAF verification applies to Romanian companies only');
  }
  const changes: PatchChanges = {};
  if (input.name !== undefined) changes.name = text(input.name) ?? '';
  if (input.cui !== undefined) changes.cui = canonicalCui(input.cui);
  if (input.registrationNumber !== undefined) changes.registrationNumber = text(input.registrationNumber);
  if (input.vatPayer !== undefined) changes.vatPayer = input.vatPayer;
  if (input.foreignTaxId !== undefined) changes.foreignTaxId = text(input.foreignTaxId);
  if (input.country !== undefined) changes.country = input.country;
  if (input.countyCode !== undefined) changes.countyCode = input.countyCode;
  if (input.sector !== undefined) changes.sector = input.sector;
  if (input.city !== undefined) changes.city = text(input.city) ?? '';
  if (input.street !== undefined) changes.street = text(input.street);
  if (input.streetNumber !== undefined) changes.streetNumber = text(input.streetNumber);
  if (input.addressDetails !== undefined) changes.addressDetails = text(input.addressDetails);
  if (input.postalCode !== undefined) changes.postalCode = text(input.postalCode);
  if (input.email !== undefined) changes.email = text(input.email);
  if (input.phone !== undefined) changes.phone = text(input.phone);
  const cnp = input.cnp === undefined ? undefined : input.cnp === null ? null : checkedCnp(input.cnp);
  return { changes, cnp };
}

export async function patchClient(
  deps: AppDeps,
  ctx: CompanyContext,
  id: string,
  input: PatchClientRequest,
  requestId?: string,
  log?: AnafLogger,
): Promise<Client> {
  const known = await findClient(deps.db, ctx, id);
  if (!known) throw notFound('client');
  const { changes, cnp } = patchChanges(known.clientType, input);
  // The CUI to verify is the one the client will have after this PATCH. ANAF is asked before the
  // transaction opens; the type was checked in patchChanges, so only a Romanian company gets here.
  const found =
    input.anafVerified === true
      ? await verifyAgainstAnaf(deps, { clientType: known.clientType, cui: changes.cui ?? known.cui }, log)
      : null;
  const now = deps.now();

  try {
    const row = await deps.db.transaction(async (tx) => {
      // Lock the row, then merge: a concurrent PATCH of other fields is applied first and not lost.
      const before = await findClient(tx, ctx, id, true);
      if (!before) throw notFound('client');
      const merged: Fields = { ...rowFields(before), ...changes };
      const address = checkedAddress(before.clientType, merged);
      const set: Partial<ClientInsert> = { ...changes };
      for (const key of ADDRESS_KEYS) if (key in changes) Object.assign(set, { [key]: address[key] });
      if (cnp !== undefined) {
        set.cnpEncrypted = cnp === null ? null : encryptField(deps.config.dataEncryptionKey, cnp, cnpAad(id));
      }
      // Verification is attested only by a found result for the CUI the client ends up with; a CUI
      // change that is not verified clears the old verification (it belonged to another company).
      const verified = found !== null && found.company.cui === merged.cui;
      if (verified) Object.assign(set, verificationColumns(found, now));
      else if (merged.cui !== before.cui) Object.assign(set, NO_VERIFICATION);
      set.updatedAt = now;

      let after: ClientRow | undefined;
      try {
        [after] = await tx
          .update(clients)
          .set(set)
          .where(and(eq(clients.id, id), eq(clients.companyId, ctx.companyId)))
          .returning();
      } catch (err) {
        if (isUniqueViolation(err) && changes.cui !== undefined && changes.cui !== null) throw new DuplicateCui(changes.cui);
        throw err;
      }
      if (!after) throw notFound('client');
      await recordAudit(
        tx,
        actor(ctx),
        {
          action: 'client.updated',
          entityType: 'client',
          entityId: id,
          payload: { before: auditView(before), after: auditView(after) },
        },
        requestId,
      );
      return after;
    });
    return toClientView(row, deps.config.dataEncryptionKey, differsFromAnaf(row, found));
  } catch (err) {
    if (err instanceof DuplicateCui) throw await duplicateConflict(deps.db, ctx, err.cui);
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// ANAF diff (read-only)
// ---------------------------------------------------------------------------------------------

/**
 * Compares the stored client with what ANAF says now. There is no write path here at all: no
 * transaction, no audit row, no UPDATE. The owner applies chosen fields through PATCH (D-02).
 */
export async function anafDiff(deps: AppDeps, ctx: CompanyContext, id: string, log?: AnafLogger): Promise<AnafDiffResponse> {
  const client = await findClient(deps.db, ctx, id);
  if (!client) throw notFound('client');
  if (client.clientType !== 'ro_company') {
    throw badRequest('ANAF checks apply to Romanian companies only', [
      { path: ['clientType'], message: 'ANAF checks apply to Romanian companies only', reason: 'anaf_not_applicable' },
    ]);
  }
  const result = await lookupAnaf(deps, client, log);
  if (result.status !== 'found') return { status: result.status, changes: [], warnings: [] };
  const current = rowComparable(client);
  const proposed = proposalComparable(result.company);
  return {
    status: 'found',
    current,
    proposed,
    changes: diffClient(current, proposed) as AnafDiffResponse['changes'],
    warnings: result.warnings,
  };
}

// ---------------------------------------------------------------------------------------------
// Archive / restore (clients are never deleted)
// ---------------------------------------------------------------------------------------------

async function setArchived(
  deps: AppDeps,
  ctx: CompanyContext,
  id: string,
  archive: boolean,
  requestId?: string,
): Promise<Client> {
  const now = deps.now();
  const row = await deps.db.transaction(async (tx) => {
    const before = await findClient(tx, ctx, id, true);
    if (!before) throw notFound('client');
    if ((before.archivedAt !== null) === archive) return before; // already in the requested state: idempotent
    const [after] = await tx
      .update(clients)
      .set({ archivedAt: archive ? now : null, updatedAt: now })
      .where(and(eq(clients.id, id), eq(clients.companyId, ctx.companyId)))
      .returning();
    if (!after) throw notFound('client');
    await recordAudit(
      tx,
      actor(ctx),
      {
        action: archive ? 'client.archived' : 'client.restored',
        entityType: 'client',
        entityId: id,
        payload: { before: auditView(before), after: auditView(after) },
      },
      requestId,
    );
    return after;
  });
  return toClientView(row, deps.config.dataEncryptionKey);
}

export const archiveClient = (deps: AppDeps, ctx: CompanyContext, id: string, requestId?: string) =>
  setArchived(deps, ctx, id, true, requestId);

export const restoreClient = (deps: AppDeps, ctx: CompanyContext, id: string, requestId?: string) =>
  setArchived(deps, ctx, id, false, requestId);
