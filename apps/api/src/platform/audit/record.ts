import type { DbOrTx } from '../../db/client';
import { auditEvents } from '../../db/schema/audit';

export interface AuditActor {
  companyId: string;
  userId: string | null;
}

export interface AuditEvent {
  action: string;
  entityType: string;
  entityId: string | null;
  payload?: Record<string, unknown>;
}

/** Lower-case key names that must never reach the audit trail (secrets and personal identifiers). */
export const FORBIDDEN_AUDIT_KEYS: ReadonlySet<string> = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'token',
  'accesstoken',
  'refreshtoken',
  'tokenhash',
  'token_hash',
  'cnp',
  'cnpencrypted',
  'cnp_encrypted',
]);

function assertNoForbiddenKeys(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoForbiddenKeys(item, `${path}[${index}]`));
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_AUDIT_KEYS.has(key.toLowerCase())) {
        throw new Error(`audit payload contains forbidden key "${key}" at ${path}`);
      }
      assertNoForbiddenKeys(child, `${path}.${key}`);
    }
  }
}

/**
 * Inserts one audit row through the given transaction handle. It never opens a transaction of its
 * own, so the row commits or rolls back together with the business change it describes.
 */
export async function recordAudit(
  tx: DbOrTx,
  actor: AuditActor,
  event: AuditEvent,
  requestId?: string,
): Promise<void> {
  const payload = event.payload ?? {};
  assertNoForbiddenKeys(payload, 'payload');
  await tx.insert(auditEvents).values({
    companyId: actor.companyId,
    actorUserId: actor.userId,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    requestId: requestId ?? null,
    payload,
  });
}

/** Copies an allow-list of keys. Callers use it to build before/after payloads. */
export function pickFields<T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const key of keys) {
    if (key in obj) out[key] = obj[key];
  }
  return out;
}
