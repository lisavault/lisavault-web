/**
 * The crypto core's public surface.
 *
 * Everything security-critical in LisaVault lives under this folder. If you are
 * reviewing this codebase for soundness, these five files are the ones that matter:
 *
 *   encoding.ts   byte/string conversions, Crockford base32, wipe, constant-time compare
 *   encstring.ts  the AES-256-GCM "v1.<iv>.<ct>" wire format
 *   item-seal.ts  the v2 item format: v1 plus item id, revision, type and place bound in
 *   kdf.ts        Argon2id / PBKDF2 derivation, HKDF expansion, authHash, param bounds
 *   kdf-pin.ts    downgrade-comparison policy — retained for the day the KDF is
 *                 per-account again; ACCOUNT_KDF makes it inert today
 *   keys.ts       account creation, unlock, password change, recovery — the key lifecycle
 *   pq-wrap.ts    post-quantum (X-Wing) wrapping of keys handed to another person
 *   rsa-wrap.ts   choosing RSA or post-quantum when wrapping; unwrapping either
 *   recovery.ts   the Recovery Kit: one printed secret → independent key + verifier
 *
 * Nothing outside this folder should call crypto.subtle directly.
 */

export * from './encoding'
export * from './encstring'
export * from './item-seal'
export * from './kdf'
// Downgrade defence for the login path. Pure policy — the storage each client pins to
// differs (localStorage / chrome.storage.local / Android prefs), the RULES must not.
export * from './kdf-pin'
export * from './keys'
// Post-quantum (X-Wing) wrapping of keys handed to another person.
export * from './pq-wrap'
export * from './recovery'
export * from './send'
export * from './totp'
