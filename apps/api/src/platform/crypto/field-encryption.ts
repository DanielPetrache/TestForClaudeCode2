import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Field-level encryption for personal identifiers stored in the database (the CNP of an individual
// client). AES-256-GCM, random 12-byte IV, 16-byte tag, the aad bound to the row so a ciphertext
// cannot be moved to another client. The key lives in the environment (DATA_ENCRYPTION_KEY), never
// in the database or in backups of it.
const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

function assertKey(key: Buffer): void {
  if (key.length !== KEY_BYTES) throw new Error('field encryption key must be exactly 32 bytes');
}

/** Returns "v1:" + base64(iv(12) | tag(16) | ciphertext). */
export function encryptField(key: Buffer, plaintext: string, aad: string): string {
  assertKey(key);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${VERSION}:${Buffer.concat([iv, tag, ciphertext]).toString('base64')}`;
}

/** Throws on a tampered payload, a wrong aad, a wrong key or an unknown version. */
export function decryptField(key: Buffer, payload: string, aad: string): string {
  assertKey(key);
  const separator = payload.indexOf(':');
  if (separator < 0 || payload.slice(0, separator) !== VERSION) {
    throw new Error('unsupported field encryption version');
  }
  const raw = Buffer.from(payload.slice(separator + 1), 'base64');
  if (raw.length < IV_BYTES + TAG_BYTES) throw new Error('field encryption payload is too short');
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const ciphertext = raw.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
