import { base64ToBytes, bytesToBase64, randomBytes, utf8ToBytes, wipe } from './encoding'
import { decryptText, encryptText, importAesKey, type EncString } from './encstring'
import { hkdf } from './kdf'

/**
 * Send — encrypted text shared by link.
 *
 *   link = <origin>/send/<accessId>#<linkSecret>
 *
 * `linkSecret` is 32 random bytes in the URL FRAGMENT, which browsers never send to any
 * server — so the server stores ciphertext it has no key for. The recipient's browser
 * derives the key from the fragment and decrypts locally.
 *
 * With a password:
 *   pw       = PBKDF2-SHA256(password, salt = linkSecret, 200k)
 *   key      = HKDF(linkSecret ‖ pw, 'lisavault-send-key-v1')     ← the password is IN the key
 *   authHash = HKDF(pw, 'lisavault-send-auth-v1')                  ← sent; server bcrypts it
 *
 * Mixing the password into the key (rather than only letting the server gate on it, as
 * Bitwarden does) means a leaked database PLUS a leaked link still needs the password.
 * The auth value uses its own label, so what the server holds says nothing about the key,
 * and it is salted by linkSecret, which the server never sees — it cannot brute-force the
 * password offline from its own records.
 *
 * ⚠️ The two HKDF labels are PROTOCOL CONSTANTS, like `bitsaver-wrap-v1`: change one and
 * every Send already in someone's inbox stops opening.
 */

const SEND_KEY_LABEL = 'lisavault-send-key-v1'
const SEND_AUTH_LABEL = 'lisavault-send-auth-v1'
const PASSWORD_ITERATIONS = 200_000
export const SEND_SECRET_BYTES = 32

export const toBase64Url = (bytes: Uint8Array): string =>
  bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/')
  return base64ToBytes(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
}

/** The fragment of a Send link, validated: 43 base64url chars → 32 bytes, or null. */
export function parseLinkSecret(fragment: string): Uint8Array | null {
  const value = fragment.replace(/^#/, '').trim()
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) return null
  try {
    const bytes = fromBase64Url(value)
    return bytes.length === SEND_SECRET_BYTES ? bytes : null
  } catch {
    return null
  }
}

async function passwordMaterial(password: string, linkSecret: Uint8Array): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey(
    'raw',
    utf8ToBytes(password.normalize('NFKC')) as BufferSource,
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: linkSecret as BufferSource, iterations: PASSWORD_ITERATIONS },
    base,
    256,
  )
  return new Uint8Array(bits)
}

/** The AES key for a Send, and (if it has a password) the value the server checks. */
export async function deriveSendKeys(
  linkSecret: Uint8Array,
  password?: string | null,
): Promise<{ key: CryptoKey; passwordHash: string | null }> {
  const pw = password ? await passwordMaterial(password, linkSecret) : null
  const ikm = pw ? new Uint8Array([...linkSecret, ...pw]) : linkSecret
  const raw = await hkdf(ikm, SEND_KEY_LABEL, 32)
  const key = await importAesKey(raw)
  wipe(raw)
  let passwordHash: string | null = null
  if (pw) {
    const auth = await hkdf(pw, SEND_AUTH_LABEL, 32)
    passwordHash = bytesToBase64(auth)
    wipe(auth)
    wipe(pw)
    if (ikm !== linkSecret) wipe(ikm)
  }
  return { key, passwordHash }
}

export interface PreparedSend {
  /** What goes to the server. None of it is readable without the link. */
  body: { data: EncString; key: EncString; name: EncString | null; passwordHash: string | null }
  /** The link fragment. Never sent anywhere except inside the link the user shares. */
  secret: string
}

/** Encrypt a text for sending. `vaultKey` wraps the link secret so the sender can copy the link again. */
export async function prepareSend(input: {
  text: string
  password?: string | null
  label?: string | null
  vaultKey: CryptoKey
}): Promise<PreparedSend> {
  const linkSecret = randomBytes(SEND_SECRET_BYTES)
  const secret = toBase64Url(linkSecret)
  const { key, passwordHash } = await deriveSendKeys(linkSecret, input.password)
  const body = {
    data: await encryptText(input.text, key),
    key: await encryptText(secret, input.vaultKey),
    name: input.label?.trim() ? await encryptText(input.label.trim(), input.vaultKey) : null,
    passwordHash,
  }
  wipe(linkSecret)
  return { body, secret }
}

/**
 * Encrypt a text for a Send-only account ("LisaVault Send").
 *
 * Same key derivation as [prepareSend] — the recipient's page cannot tell the two apart —
 * but with no vault key there is nothing to wrap the link secret under, so the body
 * carries no `key` and no `name`. The link exists only where this function's caller
 * shows it: it can never be rebuilt, by the sender or by us.
 */
export async function prepareSendOnly(input: {
  text: string
  password?: string | null
}): Promise<{ body: { data: EncString; passwordHash: string | null }; secret: string }> {
  const linkSecret = randomBytes(SEND_SECRET_BYTES)
  const secret = toBase64Url(linkSecret)
  const { key, passwordHash } = await deriveSendKeys(linkSecret, input.password)
  const body = { data: await encryptText(input.text, key), passwordHash }
  wipe(linkSecret)
  return { body, secret }
}

/** Decrypt a Send in the recipient's browser. Throws if the link or password is wrong. */
export async function openSend(data: EncString, linkSecret: Uint8Array, password?: string | null): Promise<string> {
  const { key } = await deriveSendKeys(linkSecret, password)
  return decryptText(data, key)
}

export const sendLink = (origin: string, accessId: string, secret: string): string =>
  `${origin.replace(/\/+$/, '')}/send/${accessId}#${secret}`
