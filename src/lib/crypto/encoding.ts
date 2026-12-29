/**
 * Byte/string conversions used across the crypto layer.
 *
 * Kept dependency-free and in one file so the encoding rules are auditable at a
 * glance — a subtle bug here corrupts vaults rather than throwing.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const utf8ToBytes = (text: string): Uint8Array => encoder.encode(text)
export const bytesToUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes)

export function bytesToBase64(bytes: Uint8Array): string {
  // Chunked so a large secure note can't blow the argument limit on String.fromCharCode.
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
  return out
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Cryptographically strong random bytes. Never Math.random anywhere in this app. */
export function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return bytes
}

/**
 * Overwrite a buffer we're done with.
 *
 * Honest caveat: JavaScript gives no guarantee the engine didn't already copy these
 * bytes elsewhere, and GC may have moved them. This shortens the window rather than
 * closing it. It is still worth doing for raw key material, which is why unwrapped
 * keys are imported as non-extractable CryptoKeys and the raw bytes wiped immediately.
 */
export function wipe(bytes: Uint8Array): void {
  bytes.fill(0)
}

/**
 * Constant-time comparison, for anything where an attacker controls one side and
 * could otherwise time their way to a match byte by byte.
 */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i]
  return diff === 0
}

/**
 * Crockford base32 — used for the Recovery Kit, which people read off paper and
 * retype. The alphabet drops I, L, O and U so there is nothing to confuse with 1 and 0,
 * and decoding maps the lookalikes back anyway.
 */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function bytesToBase32(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let output = ''
  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i]
    bits += 8
    while (bits >= 5) {
      output += CROCKFORD[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += CROCKFORD[(value << (5 - bits)) & 31]
  return output
}

export function base32ToBytes(input: string): Uint8Array {
  const cleaned = input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')

  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of cleaned) {
    const index = CROCKFORD.indexOf(char)
    if (index === -1) throw new Error(`Invalid character in code: ${char}`)
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}

/** RFC 4648 base32 (A–Z, 2–7) — the alphabet TOTP secrets use. Different from above. */
const RFC4648 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function rfc4648Base32ToBytes(input: string): Uint8Array {
  const cleaned = input.toUpperCase().replace(/[\s=-]/g, '')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of cleaned) {
    const index = RFC4648.indexOf(char)
    if (index === -1) throw new Error('Invalid base32 secret')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return new Uint8Array(out)
}
