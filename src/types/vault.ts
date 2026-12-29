import type { EncString } from '@/lib/crypto'

/**
 * The vault's data model.
 *
 * Two layers, and the distinction matters:
 *
 *   Encrypted*  — what the server holds and what crosses the wire. The payload is one
 *                 opaque EncString; the server can read only the metadata beside it.
 *   Decrypted*  — what exists in memory after unlock, and only there.
 *
 * The server keeps a mirror of these constants; keep the two in step.
 */

export const CipherType = {
  Login: 1,
  Note: 2,
  Card: 3,
  Identity: 4,
} as const

export type CipherType = (typeof CipherType)[keyof typeof CipherType]

export const CIPHER_TYPE_LABELS: Record<CipherType, string> = {
  [CipherType.Login]: 'Login',
  [CipherType.Note]: 'Secure note',
  [CipherType.Card]: 'Card',
  [CipherType.Identity]: 'Identity',
}

// ── the encrypted payload's inner shape ─────────────────────────

export interface LoginUri {
  uri: string
  /** How autofill would match this URI. Stored now, used when the extension ships. */
  match?: 'domain' | 'host' | 'exact' | 'never'
}

export interface PasswordHistoryEntry {
  password: string
  changedAt: string
}

/**
 * A passkey kept inside a login. Written by the Android app (1.14.0+); the web does not
 * create or use passkeys yet, but it MUST carry them through every save untouched —
 * dropping this field deletes the user's passkey. Field names follow Bitwarden's export
 * shape and are a stored format: never rename one. Binary values are base64url.
 */
export interface Fido2Credential {
  credentialId: string
  keyType: string
  keyAlgorithm: string
  keyCurve: string
  /** Private key (PKCS#8). Never display, copy, share or log it. */
  keyValue: string
  rpId: string
  rpName: string
  userHandle: string
  userName: string
  userDisplayName: string
  counter: number
  discoverable: boolean
  creationDate: string
}

export interface LoginData {
  username: string
  password: string
  /** base32 secret or a full otpauth:// URI — see lib/crypto/totp.ts. */
  totp?: string
  uris: LoginUri[]
  passwordHistory?: PasswordHistoryEntry[]
  passwordUpdatedAt?: string
  /** Passkeys saved by the Android app or the browser extension. Carry through unchanged — see Fido2Credential. */
  fido2Credentials?: Fido2Credential[]
}

export interface CardData {
  cardholderName: string
  brand: string
  number: string
  expMonth: string
  expYear: string
  code: string
}

export interface IdentityData {
  title: string
  firstName: string
  lastName: string
  email: string
  phone: string
  /** India-first: PAN and Aadhaar are the documents people actually need to store. */
  panNumber: string
  aadhaarNumber: string
  passportNumber: string
  licenseNumber: string
  address1: string
  address2: string
  city: string
  state: string
  postalCode: string
  country: string
  company: string
}

export interface CustomField {
  name: string
  value: string
  type: 'text' | 'hidden' | 'boolean'
}

/**
 * The decrypted item body — everything inside the single encrypted blob.
 * The name lives in here too, so the server never learns what anything is called.
 */
export interface CipherData {
  name: string
  notes: string
  fields: CustomField[]
  login?: LoginData
  card?: CardData
  identity?: IdentityData
}

// ── as stored / transferred ─────────────────────────────────────

export interface EncryptedCipher {
  id: string
  type: CipherType
  folderId: string | null
  /**
   * The shared collection this item belongs to, or null for a personal item.
   *
   * ⚠️ This decides WHICH KEY decrypts `data`: null means the owner's vault key, set
   * means that collection's key. It cannot be inferred from the ciphertext, and using
   * the wrong key fails as an authentication error rather than producing garbage.
   */
  collectionId: string | null
  favorite: boolean
  /** The whole CipherData, encrypted under the key `collectionId` selects. */
  data: EncString
  deletedAt: string | null
  revisionDate: string
  createdAt: string
}

export interface EncryptedFolder {
  id: string
  name: EncString
  revisionDate: string
  createdAt: string
}

// ── as held in memory after unlock ──────────────────────────────

export interface DecryptedCipher extends Omit<EncryptedCipher, 'data'> {
  data: CipherData
  /** Set when the blob won't decrypt, so one bad row can't blank the whole vault. */
  decryptError?: string
  /** v2 items: the authenticated id + revision inside the blob (null/absent for v1). */
  seal?: { id: string; revision: number } | null
  /** v2 items: this copy looks copied or rolled back — shown to the person, never hidden. */
  integrity?: 'copied' | 'rolled_back'
}

export interface DecryptedFolder extends Omit<EncryptedFolder, 'name'> {
  name: string
}

// ── account ─────────────────────────────────────────────────────

export interface KdfParams {
  type: 'argon2id' | 'pbkdf2'
  iterations: number
  memory: number
  parallelism: number
}

export interface UserPrefs {
  theme: 'system' | 'light' | 'dark'
  autoLockMinutes: number
  lockOnHide: boolean
  clipboardClearSeconds: number
  showBreachWarnings: boolean
  defaultGenerator?: unknown
}

export interface Profile {
  id: string
  email: string
  name: string
  emailVerified: boolean
  masterPasswordHint: string
  kdf: KdfParams
  plan: { tier: 'free' | 'premium' | 'family'; status: string; currentPeriodEnd: string | null }
  twoFactorEnabled: boolean
  hasRecoveryKit: boolean
  prefs: UserPrefs
  createdAt: string
  revisionDate: string
}

export interface KeyBundle {
  protectedSymmetricKey: EncString
  protectedPrivateKey: EncString | null
  publicKey: string | null
  /** Post-quantum (X-Wing) pair — null until this account has signed in on an updated client. */
  pqPublicKey?: string | null
  protectedPqPrivateKey?: EncString | null
}

// ── helpers ─────────────────────────────────────────────────────

export const emptyCipherData = (type: CipherType): CipherData => {
  const base: CipherData = { name: '', notes: '', fields: [] }
  if (type === CipherType.Login) {
    base.login = { username: '', password: '', totp: '', uris: [{ uri: '' }] }
  }
  if (type === CipherType.Card) {
    base.card = { cardholderName: '', brand: '', number: '', expMonth: '', expYear: '', code: '' }
  }
  if (type === CipherType.Identity) {
    base.identity = {
      title: '', firstName: '', lastName: '', email: '', phone: '',
      panNumber: '', aadhaarNumber: '', passportNumber: '', licenseNumber: '',
      address1: '', address2: '', city: '', state: '', country: 'India',
      postalCode: '', company: '',
    }
  }
  return base
}

/** The subtitle under an item's name in the list — whatever identifies it at a glance. */
export const cipherSubtitle = (cipher: DecryptedCipher): string => {
  const { data, type } = cipher
  if (type === CipherType.Login) return data.login?.username || ''
  if (type === CipherType.Card) {
    const digits = (data.card?.number || '').replace(/\s/g, '')
    return digits ? `•••• ${digits.slice(-4)}` : data.card?.brand || ''
  }
  if (type === CipherType.Identity) {
    return [data.identity?.firstName, data.identity?.lastName].filter(Boolean).join(' ')
  }
  return 'Secure note'
}

/** The hostname an item points at, used for icons, grouping and breach links. */
export const primaryHost = (cipher: DecryptedCipher): string | null => {
  const uri = cipher.data.login?.uris?.find((u) => u.uri)?.uri
  if (!uri) return null
  try {
    return new URL(uri.includes('://') ? uri : `https://${uri}`).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}
