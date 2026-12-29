import { bytesToBase64, base64ToBytes, randomBytes, wipe } from './encoding'
import { decryptBytes, encryptBytes, importAesKey, type EncString } from './encstring'
import {
  DEFAULT_KDF,
  deriveAuthHash,
  deriveMasterKey,
  deriveStretchedMasterKey,
  type KdfParams,
} from './kdf'
import { generatePqKeyPair } from './pq-wrap'
import { deriveRecoveryMaterial, generateRecoveryCode } from './recovery'

/**
 * Key lifecycle: create an account, unlock one, change the master password, recover.
 *
 * The scheme, once:
 *
 *   masterPassword ──KDF──► masterKey ──HKDF──► stretchedMasterKey
 *                                │
 *                                └──PBKDF2(1)──► authHash ──► server (bcrypted again)
 *
 *   vaultKey (32 random bytes) encrypts every item, and is stored ONLY wrapped:
 *       AES-GCM(vaultKey, stretchedMasterKey)   ← opened by the master password
 *       AES-GCM(vaultKey, recoveryKey)          ← opened by the Recovery Kit
 *
 * Wrapping a random key, rather than encrypting items under the master password
 * directly, is what makes recovery and password changes cheap: only 32 bytes are ever
 * re-wrapped, never the vault.
 *
 * ── on non-extractable keys ─────────────────────────────────────
 * The long-lived vault key this module hands back is always non-extractable: script
 * running in the page can *use* it but cannot read its bytes out to send somewhere.
 * Operations that genuinely need the raw bytes (re-wrapping under a new password)
 * never touch the long-lived key — they re-derive from the credential the user just
 * typed, use the bytes, and wipe them. Raw vault-key bytes therefore exist only inside
 * the four functions below, never in application state.
 */

export interface AccountCreation {
  authHash: string
  kdf: KdfParams
  protectedSymmetricKey: EncString
  protectedSymmetricKeyRecovery: EncString
  recoveryVerifier: string
  publicKey: string
  protectedPrivateKey: EncString
  /** Post-quantum (X-Wing) key pair for keys other people hand to this account — see pq-wrap.ts. */
  pqPublicKey: string
  protectedPqPrivateKey: EncString
  /** Shown to the user exactly once. Never sent anywhere, never recoverable. */
  recoveryCode: string
  vaultKey: CryptoKey
}

/** What the server needs after a password change or a finished recovery. */
export interface RewrapResult {
  authHash: string
  kdf: KdfParams
  protectedSymmetricKey: EncString
  protectedSymmetricKeyRecovery: EncString
  recoveryVerifier: string
  recoveryCode: string
  vaultKey: CryptoKey
}

/**
 * RSA-OAEP-2048 keypair, generated at signup even though nothing uses it yet.
 *
 * Sharing (family plans, shared collections) needs asymmetric keys, and retrofitting
 * them later would mean a migration touching every account. Generating them on day one
 * costs about a second at signup and saves that entirely.
 */
async function generateRsaKeyPair(vaultKey: CryptoKey): Promise<{
  publicKey: string
  protectedPrivateKey: EncString
}> {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true, // the private key must be exportable so it can be wrapped, then discarded
    ['encrypt', 'decrypt'],
  )

  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))

  const protectedPrivateKey = await encryptBytes(pkcs8, vaultKey)
  wipe(pkcs8)

  return { publicKey: bytesToBase64(spki), protectedPrivateKey }
}

/**
 * Derive the wrapping key for a given password. Shared by every path below so the
 * derivation can only be got wrong in one place.
 */
async function stretchedKeyFor(
  email: string,
  masterPassword: string,
  kdf: KdfParams,
): Promise<{ stretchedKey: CryptoKey; authHash: string }> {
  const masterKey = await deriveMasterKey(masterPassword, email, kdf)
  const authHash = await deriveAuthHash(masterKey, masterPassword)
  const stretchedBytes = await deriveStretchedMasterKey(masterKey)
  wipe(masterKey)
  const stretchedKey = await importAesKey(stretchedBytes)
  wipe(stretchedBytes)
  return { stretchedKey, authHash }
}

/**
 * Wrap a set of raw vault-key bytes under a password and a brand-new Recovery Kit.
 * The caller is responsible for wiping `vaultKeyBytes` afterwards.
 */
async function wrapForPassword(
  email: string,
  masterPassword: string,
  vaultKeyBytes: Uint8Array,
  kdf: KdfParams,
): Promise<Omit<RewrapResult, 'vaultKey'>> {
  const { stretchedKey, authHash } = await stretchedKeyFor(email, masterPassword, kdf)

  const recoveryCode = generateRecoveryCode()
  const { recoveryKey, recoveryVerifier } = await deriveRecoveryMaterial(recoveryCode)

  return {
    authHash,
    kdf,
    protectedSymmetricKey: await encryptBytes(vaultKeyBytes, stretchedKey),
    protectedSymmetricKeyRecovery: await encryptBytes(vaultKeyBytes, recoveryKey),
    recoveryVerifier,
    recoveryCode,
  }
}

/**
 * Everything a new account needs, computed locally. The caller posts the result to
 * register/complete and shows the user their Recovery Kit.
 */
export async function createAccountKeys(
  email: string,
  masterPassword: string,
  kdf: KdfParams = DEFAULT_KDF,
): Promise<AccountCreation> {
  // The vault key: random, never derived from anything the user chose.
  const vaultKeyBytes = randomBytes(32)
  const wrapped = await wrapForPassword(email, masterPassword, vaultKeyBytes, kdf)

  const vaultKey = await importAesKey(vaultKeyBytes)
  wipe(vaultKeyBytes)

  const { publicKey, protectedPrivateKey } = await generateRsaKeyPair(vaultKey)
  const { pqPublicKey, protectedPqPrivateKey } = await generatePqKeyPair(vaultKey)

  return { ...wrapped, publicKey, protectedPrivateKey, pqPublicKey, protectedPqPrivateKey, vaultKey }
}

/** The credential to send at login. Derives, hashes, and forgets the master key. */
export async function computeAuthHash(
  email: string,
  masterPassword: string,
  kdf: KdfParams,
): Promise<string> {
  const masterKey = await deriveMasterKey(masterPassword, email, kdf)
  const authHash = await deriveAuthHash(masterKey, masterPassword)
  wipe(masterKey)
  return authHash
}

/**
 * Unlock: turn the master password plus the server's wrapped key into a usable vault
 * key. Throws if the password is wrong — GCM authentication fails, and there is
 * nothing further to check.
 */
export async function unlockVaultKey(
  email: string,
  masterPassword: string,
  protectedSymmetricKey: EncString,
  kdf: KdfParams,
): Promise<CryptoKey> {
  const { stretchedKey } = await stretchedKeyFor(email, masterPassword, kdf)
  const vaultKeyBytes = await decryptBytes(protectedSymmetricKey, stretchedKey)
  const vaultKey = await importAesKey(vaultKeyBytes)
  wipe(vaultKeyBytes)
  return vaultKey
}

/**
 * The raw vault key bytes, re-derived from the master password.
 *
 * Exists for exactly one caller: emergency access, which must RSA-encrypt the vault key
 * to a trusted contact's public key and therefore needs the bytes, not a CryptoKey.
 *
 * It re-derives rather than exporting the session's key for the same reason
 * `changeMasterPassword` does — the long-lived vault key is imported NON-extractable
 * everywhere, so a stray bug cannot serialise it out. That property is worth keeping
 * even at the cost of one more Argon2 derivation.
 *
 * It also has a useful side effect: handing someone else a way into your vault now
 * requires proving you are still you.
 *
 * ⚠️ The caller owns the returned bytes and MUST `wipe()` them when done.
 */
export async function deriveRawVaultKey(
  email: string,
  masterPassword: string,
  protectedSymmetricKey: EncString,
  kdf: KdfParams,
): Promise<Uint8Array> {
  const { stretchedKey } = await stretchedKeyFor(email, masterPassword, kdf)
  return decryptBytes(protectedSymmetricKey, stretchedKey)
}

/**
 * Change the master password.
 *
 * Re-derives the vault key from the CURRENT password — which the user has just proven
 * they know — rather than exporting the in-memory key, so the long-lived key never has
 * to be extractable. Then re-wraps those same bytes under the new password.
 *
 * Note what is absent: any re-encryption of items. The vault key is unchanged, so every
 * stored ciphertext stays byte-for-byte as it was.
 *
 * A fresh Recovery Kit is minted at the same time. The old kit would otherwise still
 * open the vault, and someone changing their password usually means to cut off whatever
 * prompted the change.
 *
 * `newKdf` defaults to the account's CURRENT parameters, not to the global defaults.
 * An account on PBKDF2 is there because Argon2id's 64 MiB was too much for that device;
 * silently "upgrading" it during a password change would leave the user unable to
 * unlock on the very device they use. Changing KDF is an explicit act.
 */
export async function changeMasterPassword(
  email: string,
  currentPassword: string,
  newPassword: string,
  protectedSymmetricKey: EncString,
  currentKdf: KdfParams,
  newKdf: KdfParams = currentKdf,
): Promise<RewrapResult & { currentAuthHash: string }> {
  const { stretchedKey, authHash: currentAuthHash } = await stretchedKeyFor(
    email,
    currentPassword,
    currentKdf,
  )
  const vaultKeyBytes = await decryptBytes(protectedSymmetricKey, stretchedKey)

  const wrapped = await wrapForPassword(email, newPassword, vaultKeyBytes, newKdf)
  const vaultKey = await importAesKey(vaultKeyBytes)
  wipe(vaultKeyBytes)

  return { ...wrapped, vaultKey, currentAuthHash }
}

/**
 * Finish recovery: open the vault with the Recovery Kit, then re-wrap under a freshly
 * chosen master password (and a new kit — the one just used is now spent).
 */
export async function completeRecovery(
  email: string,
  recoveryCode: string,
  protectedSymmetricKeyRecovery: EncString,
  newPassword: string,
  kdf: KdfParams = DEFAULT_KDF,
): Promise<RewrapResult> {
  const { recoveryKey } = await deriveRecoveryMaterial(recoveryCode)
  const vaultKeyBytes = await decryptBytes(protectedSymmetricKeyRecovery, recoveryKey)

  const wrapped = await wrapForPassword(email, newPassword, vaultKeyBytes, kdf)
  const vaultKey = await importAesKey(vaultKeyBytes)
  wipe(vaultKeyBytes)

  return { ...wrapped, vaultKey }
}

/**
 * Mint a new Recovery Kit without changing the master password.
 * Requires the current password, because whoever holds a kit can later reset the
 * password — rotating one is as sensitive as changing the other.
 */
export async function rotateRecoveryKit(
  email: string,
  masterPassword: string,
  protectedSymmetricKey: EncString,
  kdf: KdfParams,
): Promise<{
  authHash: string
  protectedSymmetricKeyRecovery: EncString
  recoveryVerifier: string
  recoveryCode: string
}> {
  const { stretchedKey, authHash } = await stretchedKeyFor(email, masterPassword, kdf)
  const vaultKeyBytes = await decryptBytes(protectedSymmetricKey, stretchedKey)

  const recoveryCode = generateRecoveryCode()
  const { recoveryKey, recoveryVerifier } = await deriveRecoveryMaterial(recoveryCode)
  const protectedSymmetricKeyRecovery = await encryptBytes(vaultKeyBytes, recoveryKey)
  wipe(vaultKeyBytes)

  return { authHash, protectedSymmetricKeyRecovery, recoveryVerifier, recoveryCode }
}

/** Unwrap the RSA private key. Unused until sharing ships; here so the format is fixed. */
export async function unwrapPrivateKey(
  protectedPrivateKey: EncString,
  vaultKey: CryptoKey,
): Promise<CryptoKey> {
  const pkcs8 = await decryptBytes(protectedPrivateKey, vaultKey)
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pkcs8 as BufferSource,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt'],
  )
  wipe(pkcs8)
  return key
}

export const importPublicKey = (publicKey: string): Promise<CryptoKey> =>
  crypto.subtle.importKey(
    'spki',
    base64ToBytes(publicKey) as BufferSource,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['encrypt'],
  )
