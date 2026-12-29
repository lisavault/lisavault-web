import { base64ToBytes, bytesToBase64, bytesToUtf8, randomBytes, utf8ToBytes } from './encoding'

/**
 * EncString — the only ciphertext format that crosses the wire.
 *
 *   v1.<iv-base64>.<ciphertext-base64>
 *
 * AES-256-GCM with a fresh 96-bit IV per encryption. GCM is authenticated, so a
 * tampered blob fails to decrypt rather than yielding garbage — no separate HMAC to
 * get wrong (Bitwarden's older AES-CBC + HMAC-SHA256 construction needs one, and
 * encrypt-then-MAC ordering is a classic place to slip).
 *
 * The version prefix exists so a future scheme can be introduced while old vaults
 * still decrypt: read the version, dispatch on it. Never reuse "v1" for anything else.
 */

const IV_BYTES = 12
const VERSION = 'v1'

export type EncString = string

export const isEncString = (value: unknown): value is EncString =>
  typeof value === 'string' && /^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/.test(value)

/** Import 32 raw bytes as a non-extractable AES-GCM key. */
export async function importAesKey(raw: Uint8Array, extractable = false): Promise<CryptoKey> {
  if (raw.length !== 32) throw new Error('AES key must be 32 bytes')
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, extractable, [
    'encrypt',
    'decrypt',
  ])
}

export async function encryptBytes(plaintext: Uint8Array, key: CryptoKey): Promise<EncString> {
  const iv = randomBytes(IV_BYTES)
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      plaintext as BufferSource,
    ),
  )
  return `${VERSION}.${bytesToBase64(iv)}.${bytesToBase64(ciphertext)}`
}

export async function decryptBytes(value: EncString, key: CryptoKey): Promise<Uint8Array> {
  const parts = value.split('.')
  if (parts.length !== 3 || parts[0] !== VERSION) {
    throw new Error('Unrecognised encrypted value')
  }
  const iv = base64ToBytes(parts[1])
  const ciphertext = base64ToBytes(parts[2])
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    )
    return new Uint8Array(plain)
  } catch {
    // GCM authentication failed: wrong key, or the ciphertext was altered. Both are
    // "we cannot read this", and saying which would be a small oracle.
    throw new Error('Could not decrypt — wrong key or corrupted data')
  }
}

export const encryptText = (text: string, key: CryptoKey): Promise<EncString> =>
  encryptBytes(utf8ToBytes(text), key)

export const decryptText = async (value: EncString, key: CryptoKey): Promise<string> =>
  bytesToUtf8(await decryptBytes(value, key))

export const encryptJson = <T>(value: T, key: CryptoKey): Promise<EncString> =>
  encryptText(JSON.stringify(value), key)

export const decryptJson = async <T>(value: EncString, key: CryptoKey): Promise<T> =>
  JSON.parse(await decryptText(value, key)) as T
