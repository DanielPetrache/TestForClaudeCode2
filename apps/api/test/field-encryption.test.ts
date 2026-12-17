import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decryptField, encryptField } from '../src/platform/crypto/field-encryption';

const KEY = randomBytes(32);
const AAD = 'client:11111111-1111-4111-8111-111111111111:cnp';
const CNP = '1850101123456';

function flipByte(payload: string, index: number): string {
  const raw = Buffer.from(payload.slice(3), 'base64');
  raw[index] = (raw[index] ?? 0) ^ 0x01;
  return `v1:${raw.toString('base64')}`;
}

describe('field encryption (AES-256-GCM, versioned, AAD-bound)', () => {
  it('decrypt(encrypt(x)) returns x and the payload starts with v1:', () => {
    const payload = encryptField(KEY, CNP, AAD);
    expect(payload.startsWith('v1:')).toBe(true);
    expect(decryptField(KEY, payload, AAD)).toBe(CNP);
  });

  it('does not contain the plaintext and handles non-ASCII text', () => {
    const payload = encryptField(KEY, CNP, AAD);
    expect(payload).not.toContain(CNP);
    expect(decryptField(KEY, encryptField(KEY, 'București ț', AAD), AAD)).toBe('București ț');
  });

  it('two encryptions of the same value differ (random IV)', () => {
    expect(encryptField(KEY, CNP, AAD)).not.toBe(encryptField(KEY, CNP, AAD));
  });

  it('a flipped ciphertext byte throws', () => {
    const payload = encryptField(KEY, CNP, AAD);
    // 12-byte IV + 16-byte tag, so index 28 is the first ciphertext byte
    expect(() => decryptField(KEY, flipByte(payload, 28), AAD)).toThrow();
  });

  it('a flipped tag byte or IV byte throws', () => {
    const payload = encryptField(KEY, CNP, AAD);
    expect(() => decryptField(KEY, flipByte(payload, 14), AAD)).toThrow();
    expect(() => decryptField(KEY, flipByte(payload, 2), AAD)).toThrow();
  });

  it('a different aad throws (a ciphertext cannot be moved to another client)', () => {
    const payload = encryptField(KEY, CNP, AAD);
    expect(() => decryptField(KEY, payload, 'client:22222222-2222-4222-8222-222222222222:cnp')).toThrow();
  });

  it('a different key throws', () => {
    const payload = encryptField(KEY, CNP, AAD);
    expect(() => decryptField(randomBytes(32), payload, AAD)).toThrow();
  });

  it('an unknown version or a truncated payload throws', () => {
    const payload = encryptField(KEY, CNP, AAD);
    expect(() => decryptField(KEY, `v2:${payload.slice(3)}`, AAD)).toThrow();
    expect(() => decryptField(KEY, payload.slice(3), AAD)).toThrow();
    expect(() => decryptField(KEY, 'v1:AAAA', AAD)).toThrow();
  });

  it('rejects a key that is not 32 bytes', () => {
    expect(() => encryptField(randomBytes(16), CNP, AAD)).toThrow();
  });
});
