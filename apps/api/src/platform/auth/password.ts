import { randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

/** argon2id with the library defaults (m=19456 KiB, t=2, p=1). */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

/** Returns false (never throws) for a wrong password or a malformed stored hash. */
export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await verify(storedHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * Burns the same argon2 work as a real verification so an unknown email costs the same as a wrong
 * password (ASVS V2). The hash is of a random string, computed once per process.
 */
export async function dummyVerify(password: string): Promise<void> {
  dummyHash ??= hash(randomBytes(24).toString('base64'));
  await verifyPassword(await dummyHash, password);
}
