import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { ml_kem768_x25519 as xwing } from '@noble/post-quantum/hybrid.js'
import { unwrapPqKeyBytes, wrapKeyToPq } from '@/lib/crypto/pq-wrap'

import { exportEncrypted } from '@/lib/vault/exporter'
import { deriveSendKeys, toBase64Url } from '@/lib/crypto/send'
import { encryptText as encryptTextForSend } from '@/lib/crypto/encstring'
import { CipherType } from '@/types/vault'
import { dirname } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  base32ToBytes,
  bytesToBase32,
  bytesToBase64,
  bytesToHex,
  deriveAuthHash,
  deriveMasterKey,
  deriveRecoveryMaterial,
  deriveStretchedMasterKey,
  encryptJson,
  encryptText,
  hkdf,
  importAesKey,
  encryptBytes,
  randomBytes,
  itemAssociatedData,
  ITEM_SEAL_LABEL,
  sealItem,
  utf8ToBytes,
  type KdfParams,
} from '@/lib/crypto'

/**
 * Emits the cross-platform crypto parity vectors.
 *
 * The web implementation is the reference: it is tested, deployed, and already holds
 * real vaults. Any second implementation (Android now, iOS later) must reproduce these
 * byte for byte, or a user who signs up on the web simply cannot unlock on their phone
 * — and because the failure is "wrong key", it looks exactly like a wrong password.
 *
 * Run with:  npx vitest run scripts/emit-crypto-vectors.test.ts
 * Output:    ../bitsaver-android/app/src/test/resources/crypto-vectors.json
 *
 * Regenerate ONLY when the crypto contract intentionally changes — and if it does,
 * every existing vault is affected, so that is a migration, not an edit.
 */

const OUTPUT = new URL(
  '../../bitsaver-android/app/src/test/resources/crypto-vectors.json',
  import.meta.url,
).pathname

// Deliberately awkward inputs: a plus-addressed mixed-case email (exercises
// normalisation) and a passphrase with spaces, punctuation and a non-ASCII character.
const EMAIL = 'Aditi.Sharma+bitsaver@Example.IN'
const MASTER_PASSWORD = 'correct horse battery staple 42 — ॐ'

const ARGON2_FAST: KdfParams = { type: 'argon2id', iterations: 2, memory: 32768, parallelism: 2 }
const ARGON2_REAL: KdfParams = { type: 'argon2id', iterations: 3, memory: 65536, parallelism: 4 }
// 300k is the FLOOR the bounds check permits, not an arbitrary cheap value — the client
// now refuses to derive below what the server accepts at registration.
const PBKDF2_FAST: KdfParams = { type: 'pbkdf2', iterations: 300000, memory: 0, parallelism: 0 }

async function kdfVector(kdf: KdfParams) {
  const masterKey = await deriveMasterKey(MASTER_PASSWORD, EMAIL, kdf)
  const stretched = await deriveStretchedMasterKey(masterKey)
  return {
    kdf,
    masterKeyHex: bytesToHex(masterKey),
    authHashBase64: await deriveAuthHash(masterKey, MASTER_PASSWORD),
    stretchedMasterKeyHex: bytesToHex(stretched),
  }
}

describe('crypto parity vectors', () => {
  it('emits vectors for the Android implementation to verify against', async () => {
    // A fixed 32-byte key, so ciphertext vectors are reproducible on any platform.
    const rawKey = new Uint8Array(
      Array.from({ length: 32 }, (_, i) => (i * 7 + 11) & 0xff),
    )
    const aesKey = await importAesKey(rawKey)

    // Encryption uses a random IV by design, so a fixed expected ciphertext is
    // impossible. Instead we ship real EncStrings produced here and require the other
    // implementation to DECRYPT them — which pins the format, the cipher, the IV
    // handling and the tag placement just as tightly.
    const encryptedText = await encryptText('bank password ॐ 🔐', aesKey)
    const encryptedJson = await encryptJson(
      { name: 'HDFC NetBanking', login: { username: 'aditi', password: 'S3cr3t!' } },
      aesKey,
    )

    // Item format v2: sealed items every platform must OPEN, and must REFUSE when shown with
    // a different type, place, id or revision (the associated data is the whole point).
    const ITEM_SEAL = { id: 'LisaVaultParityItem01_', revision: 7 }
    const ITEM_PLAIN = JSON.stringify({ name: 'GST portal', login: { username: 'sharma', password: 'P@ss-ॐ' } })
    const sealedPersonal = await sealItem(ITEM_PLAIN, aesKey, { type: 1, place: 'personal' }, ITEM_SEAL)
    const sealedShared = await sealItem(ITEM_PLAIN, aesKey, { type: 3, place: '65f0c0ffee0000000000abcd' }, { id: ITEM_SEAL.id, revision: 1 })
    const swapRev = (blob: string, rev: string) => { const p = blob.split('.'); p[2] = rev; return p.join('.') }

    // A fixed Recovery Kit code — NOT randomly generated, so the derivation is pinned.
    // The body is the entire Crockford alphabet, which is exactly 32 characters: one
    // valid kit body that also exercises every symbol in the encoding.
    const recoveryCode = 'BS1-01234567-89ABCDEF-GHJKMNPQ-RSTVWXYZ'
    const recovery = await deriveRecoveryMaterial(recoveryCode)

    /**
     * Deliberately a DIFFERENT password from the master password used above: an archive
     * password protects a file that gets shared and stored elsewhere, and one must never
     * unlock the other.
     */
    const EXPORT_PASSWORD = 'archive-password-for-parity'
    const exportArchive = await exportEncrypted(
      [
        {
          id: 'c1',
          type: CipherType.Login,
          folderId: 'f1',
          favorite: true,
          data: {
            name: 'Parity Bank',
            notes: 'exported by the web implementation',
            fields: [],
            login: {
              username: 'aditi@example.in',
              password: 'correct horse battery staple',
              totp: '',
              uris: [{ uri: 'https://bank.example.in', match: null }],
            },
          },
          deletedAt: null,
          revisionDate: '2026-09-05T00:00:00.000Z',
          createdAt: '2026-09-05T00:00:00.000Z',
        },
      ] as unknown as Parameters<typeof exportEncrypted>[0],
      [{ id: 'f1', name: 'Finance' }] as unknown as Parameters<typeof exportEncrypted>[1],
      EXPORT_PASSWORD,
      // Fast KDF params so the suite stays quick; Android reads them out of the header.
      { type: 'argon2id', iterations: 2, memory: 16384, parallelism: 1 },
    )

    // ── Send (2026-11-13) ── a link made on one platform must open on the other.
    // Fixed link secret + password; the ciphertexts are real web output that Android must
    // decrypt, and the password check value must match byte for byte.
    const SEND_SECRET = Uint8Array.from({ length: 32 }, (_, i) => (i * 7 + 3) & 0xff)
    const SEND_TEXT = 'Wi-Fi: HomeNet / P@ss,9876 — ॐ'
    const sendWithPw = await deriveSendKeys(SEND_SECRET, 'tiger 🐯')
    const sendNoPw = await deriveSendKeys(SEND_SECRET)
    const sendVectors = {
      secretB64u: toBase64Url(SEND_SECRET),
      password: 'tiger 🐯',
      text: SEND_TEXT,
      passwordHash: sendWithPw.passwordHash,
      dataWithPassword: await encryptTextForSend(SEND_TEXT, sendWithPw.key),
      dataNoPassword: await encryptTextForSend(SEND_TEXT, sendNoPw.key),
    }

    // Post-quantum wrapping (X-Wing). The wraps are random web output; another platform must
    // OPEN them from the fixed seed: X-Wing decapsulate → HKDF(info) → AES-256-GCM.
    const PQ_SEED = Uint8Array.from({ length: 32 }, (_, i) => (i * 11 + 5) & 0xff)
    const PQ_KEY = Uint8Array.from({ length: 32 }, (_, i) => (255 - i * 3) & 0xff)
    const pqPublic = bytesToBase64(xwing.keygen(PQ_SEED).publicKey)
    const pqVectors = {
      scheme: 'X-Wing (ML-KEM-768 + X25519), draft-connolly-cfrg-xwing-kem; KEK = HKDF-SHA256(sharedSecret, info = "lisavault-pq-wrap-v1\n" + purpose); AES-256-GCM, no associated data',
      seedHex: bytesToHex(PQ_SEED),
      publicKeyB64: pqPublic,
      keyHex: bytesToHex(PQ_KEY),
      cases: [
        { purpose: 'collection', wrapped: await wrapKeyToPq(PQ_KEY, pqPublic, 'collection') },
        { purpose: 'emergency', wrapped: await wrapKeyToPq(PQ_KEY, pqPublic, 'emergency') },
      ],
    }

    const vectors = {
      pqWrap: pqVectors,
      send: sendVectors,
      $comment:
        'Generated from the web implementation by scripts/emit-crypto-vectors.test.ts. '
        + 'The Android crypto MUST reproduce every value below byte for byte. '
        + 'Do not hand-edit.',
      generatedAt: '2026-08-19',
      input: { email: EMAIL, masterPassword: MASTER_PASSWORD },

      // Salt is derived from the email, and normalisation (trim + lowercase) matters:
      // get it wrong and every derived key differs.
      saltUtf8: `bitsaver:${EMAIL.trim().toLowerCase()}`,
      saltHex: bytesToHex(utf8ToBytes(`bitsaver:${EMAIL.trim().toLowerCase()}`)),

      kdf: {
        argon2idFast: await kdfVector(ARGON2_FAST),
        argon2idReal: await kdfVector(ARGON2_REAL),
        pbkdf2: await kdfVector(PBKDF2_FAST),
      },

      hkdf: {
        ikmHex: bytesToHex(rawKey),
        cases: [
          { info: 'bitsaver-wrap-v1', outputHex: bytesToHex(await hkdf(rawKey, 'bitsaver-wrap-v1', 32)) },
          { info: 'bitsaver-recovery-key-v1', outputHex: bytesToHex(await hkdf(rawKey, 'bitsaver-recovery-key-v1', 32)) },
          { info: 'bitsaver-recovery-auth-v1', outputHex: bytesToHex(await hkdf(rawKey, 'bitsaver-recovery-auth-v1', 32)) },
          { info: 'bitsaver-export-v1', outputHex: bytesToHex(await hkdf(rawKey, 'bitsaver-export-v1', 32)) },
        ],
      },

      aesGcm: {
        keyHex: bytesToHex(rawKey),
        keyBase64: bytesToBase64(rawKey),
        // Must decrypt to exactly `plaintext`.
        decryptCases: [
          { encString: encryptedText, plaintext: 'bank password ॐ 🔐' },
          {
            encString: encryptedJson,
            plaintextJson: {
              name: 'HDFC NetBanking',
              login: { username: 'aditi', password: 'S3cr3t!' },
            },
          },
        ],
      },

      itemSeal: {
        label: ITEM_SEAL_LABEL,
        keyHex: bytesToHex(rawKey),
        associatedDataExample: {
          seal: ITEM_SEAL,
          binding: { type: 1, place: 'personal' },
          utf8: new TextDecoder().decode(itemAssociatedData(ITEM_SEAL, { type: 1, place: 'personal' })),
        },
        // Must open to `plaintext`, and report `seal`.
        openCases: [
          { encString: sealedPersonal, type: 1, place: 'personal', plaintext: ITEM_PLAIN, seal: ITEM_SEAL },
          { encString: sealedShared, type: 3, place: '65f0c0ffee0000000000abcd', plaintext: ITEM_PLAIN, seal: { id: ITEM_SEAL.id, revision: 1 } },
        ],
        // Must FAIL to open.
        refuseCases: [
          { why: 'different type', encString: sealedPersonal, type: 2, place: 'personal' },
          { why: 'different place', encString: sealedPersonal, type: 1, place: '65f0c0ffee0000000000abcd' },
          { why: 'shared item shown as personal', encString: sealedShared, type: 3, place: 'personal' },
          { why: 'revision edited', encString: swapRev(sealedPersonal, '8'), type: 1, place: 'personal' },
        ],
      },

      recoveryKit: {
        code: recoveryCode,
        // Only the verifier ever leaves the device; the key must never be transmitted.
        verifierBase64: recovery.recoveryVerifier,
        // Proven by decrypting this, since a CryptoKey's bytes can't be exported.
        encStringUnderRecoveryKey: await encryptText(
          'recovered',
          (await deriveRecoveryMaterial(recoveryCode)).recoveryKey,
        ),
        plaintext: 'recovered',
      },

      /**
       * A REAL encrypted archive, produced by the web exporter.
       *
       * 🔴 This is the one vector that protects a file a user already has. An encrypted
       * export is written once and opened years later, possibly on the other platform,
       * from cloud storage — so the archive format is a contract with the past, not just
       * between the two clients.
       *
       * Three things have to agree for it to open, and each has been a plausible
       * "harmless" edit at some point: the KDF salt is `bitsaver:export:<base64 salt>`
       * (the exporter passes `export:<salt>` where the KDF expects an email), the HKDF
       * label is `bitsaver-export-v1`, and the payload is one AES-GCM EncString of
       * `{ folders, items }`. Android decrypts this exact file in
       * `VaultExportParityTest`, so changing any of them fails a test rather than a
       * customer's backup.
       */
      encryptedExport: {
        archivePassword: EXPORT_PASSWORD,
        // The whole file, exactly as the web writes it.
        archive: exportArchive,
        // What Android must recover from it.
        expected: {
          itemName: 'Parity Bank',
          itemUsername: 'aditi@example.in',
          itemPassword: 'correct horse battery staple',
          folderName: 'Finance',
        },
      },

      crockfordBase32: {
        // Round-trip plus the lookalike mapping people rely on when retyping a kit.
        cases: [
          { bytesHex: bytesToHex(rawKey.slice(0, 20)), encoded: bytesToBase32(rawKey.slice(0, 20)) },
          { input: 'O1', equivalentTo: '01', bytesHex: bytesToHex(base32ToBytes('O1')) },
          { input: 'IL', equivalentTo: '11', bytesHex: bytesToHex(base32ToBytes('IL')) },
        ],
      },
    }

    // Written only when the Android project sits beside this one; in a checkout of this
    // repository on its own the vectors are generated and checked, and never written outside it.
    if (existsSync(new URL('../../bitsaver-android/app', import.meta.url))) {
      mkdirSync(dirname(OUTPUT), { recursive: true })
      writeFileSync(OUTPUT, `${JSON.stringify(vectors, null, 2)}\n`)
    }

    // Sanity: the vectors themselves must be self-consistent.
    expect(vectors.kdf.argon2idReal.masterKeyHex).toHaveLength(64)
    expect(vectors.kdf.argon2idFast.masterKeyHex).not.toBe(vectors.kdf.argon2idReal.masterKeyHex)
    expect(vectors.hkdf.cases[1].outputHex).not.toBe(vectors.hkdf.cases[2].outputHex)
    expect(vectors.aesGcm.decryptCases[0].encString.startsWith('v1.')).toBe(true)
    expect(vectors.pqWrap.cases[0].wrapped.startsWith('pq1.')).toBe(true)
    {
      // The published wraps must open from the published seed, for both purposes, and not crosswise.
      const holder = await importAesKey(randomBytes(32))
      const protectedSeed = await encryptBytes(PQ_SEED, holder)
      for (const c of vectors.pqWrap.cases) {
        expect(bytesToHex(await unwrapPqKeyBytes(c.wrapped, protectedSeed, holder, c.purpose as 'collection' | 'emergency'))).toBe(vectors.pqWrap.keyHex)
      }
      await expect(unwrapPqKeyBytes(vectors.pqWrap.cases[0].wrapped, protectedSeed, holder, 'emergency')).rejects.toThrow()
    }
    expect(vectors.itemSeal.openCases[0].encString.startsWith('v2.LisaVaultParityItem01_.7.')).toBe(true)
    expect(vectors.itemSeal.openCases[0].encString).not.toContain('sharma')
    // The archive must be genuinely encrypted — a plaintext password in the file would
    // mean the exporter silently produced an unencrypted archive.
    expect(vectors.encryptedExport.archive).not.toContain('correct horse battery staple')
    expect(JSON.parse(vectors.encryptedExport.archive).encrypted).toBe(true)

    console.log(`\n  wrote ${OUTPUT}\n`)
  }, 120000)
})
