// RED stub: replaced by the real AES-256-GCM implementation in the GREEN commit.
export function encryptField(_key: Buffer, _plaintext: string, _aad: string): string {
  throw new Error('not implemented');
}

export function decryptField(_key: Buffer, _payload: string, _aad: string): string {
  throw new Error('not implemented');
}
