import { describe, expect, it } from 'vitest'

import { importAesKey } from '@/lib/crypto'
import { randomBytes } from '@/lib/crypto/encoding'
import {
  decryptAttachment,
  decryptAttachmentName,
  encryptFile,
  formatBytes,
} from './attachments'

/**
 * Attachment crypto.
 *
 * The property that matters is the round trip: a file encrypted here must come back
 * byte for byte, with its name and type, and nothing recognisable about it may appear
 * in what gets uploaded. Everything else is detail.
 */

const vaultKey = async () => importAesKey(randomBytes(32))

const fileOf = (name: string, type: string, bytes: Uint8Array) =>
  new File([bytes as BufferSource], name, { type })

describe('round trip', () => {
  it('returns the exact bytes, name and type', async () => {
    const key = await vaultKey()
    const original = randomBytes(4096)
    const encrypted = await encryptFile(fileOf('passport.pdf', 'application/pdf', original), key)

    const restored = await decryptAttachment(
      encrypted.blob,
      encrypted.encKey,
      encrypted.encName,
      key,
    )

    expect(restored.name).toBe('passport.pdf')
    expect(restored.type).toBe('application/pdf')
    expect(new Uint8Array(await restored.arrayBuffer())).toEqual(original)
  })

  it('survives an empty file', async () => {
    const key = await vaultKey()
    const encrypted = await encryptFile(fileOf('empty.txt', 'text/plain', new Uint8Array(0)), key)
    const restored = await decryptAttachment(encrypted.blob, encrypted.encKey, encrypted.encName, key)
    expect(restored.size).toBe(0)
    expect(restored.name).toBe('empty.txt')
  })

  it('gives a file with no type a usable default rather than an empty string', async () => {
    const key = await vaultKey()
    const encrypted = await encryptFile(fileOf('notes', '', randomBytes(16)), key)
    const restored = await decryptAttachment(encrypted.blob, encrypted.encKey, encrypted.encName, key)
    expect(restored.type).toBe('application/octet-stream')
  })
})

describe('what the server actually receives', () => {
  it('the uploaded blob contains none of the plaintext', async () => {
    const key = await vaultKey()
    // A distinctive, compressible plaintext — if any of it survived into the blob
    // unencrypted, a substring search finds it.
    const secret = new TextEncoder().encode('ACCOUNT 4111111111111111 PIN 0000'.repeat(40))
    const encrypted = await encryptFile(fileOf('card.txt', 'text/plain', secret), key)

    const asText = new TextDecoder('utf-8', { fatal: false }).decode(encrypted.blob)
    expect(asText).not.toContain('4111111111111111')
    expect(asText).not.toContain('ACCOUNT')
  })

  it('the filename never leaves in the clear', async () => {
    const key = await vaultKey()
    const encrypted = await encryptFile(
      fileOf('divorce-settlement-final.docx', 'application/msword', randomBytes(64)),
      key,
    )
    // encName is the ONLY place the name exists, and it is an EncString.
    expect(encrypted.encName).toMatch(/^v1\./)
    expect(encrypted.encName).not.toContain('divorce')
    expect(encrypted.encName).not.toContain('docx')
  })

  it('every file gets a different key, so one file key never opens another', async () => {
    const key = await vaultKey()
    const bytes = randomBytes(64)
    const a = await encryptFile(fileOf('a.bin', '', bytes), key)
    const b = await encryptFile(fileOf('b.bin', '', bytes), key)

    expect(a.encKey).not.toBe(b.encKey)
    // Identical plaintext, different keys and IVs — the ciphertext must differ too, or
    // the server could tell that two users stored the same file.
    expect(a.blob).not.toEqual(b.blob)

    await expect(decryptAttachment(a.blob, b.encKey, a.encName, key)).rejects.toThrow()
  })

  it('the blob is raw bytes, not base64 — a 1 MB file must not become 1.4 MB', async () => {
    const key = await vaultKey()
    const size = 1024 * 1024
    // Filled deterministically rather than with randomBytes: crypto.getRandomValues
    // refuses more than 65,536 bytes in one call (a WebCrypto spec limit). Nothing in
    // the app hits it — randomBytes is only ever asked for 12- and 32-byte values — but
    // it is worth knowing before somebody reaches for it to build a large test fixture.
    const big = new Uint8Array(size).map((_, index) => index % 251)
    const encrypted = await encryptFile(fileOf('big.bin', '', big), key)
    // 12-byte IV + 16-byte GCM tag, and nothing else.
    expect(encrypted.blob.length).toBe(size + 12 + 16)
  })
})

describe('failure modes', () => {
  it('a tampered blob is refused rather than yielding garbage', async () => {
    const key = await vaultKey()
    const encrypted = await encryptFile(fileOf('a.bin', '', randomBytes(256)), key)

    // Flip one bit in the ciphertext. GCM is authenticated, so this must fail loudly —
    // silently returning corrupted bytes is how a "restored" backup turns out to be junk.
    const tampered = encrypted.blob.slice()
    tampered[100] ^= 0x01

    await expect(
      decryptAttachment(tampered, encrypted.encKey, encrypted.encName, key),
    ).rejects.toThrow(/could not be decrypted|damaged/i)
  })

  it('another account’s vault key cannot open it', async () => {
    const mine = await vaultKey()
    const theirs = await vaultKey()
    const encrypted = await encryptFile(fileOf('a.bin', '', randomBytes(64)), mine)

    await expect(
      decryptAttachment(encrypted.blob, encrypted.encKey, encrypted.encName, theirs),
    ).rejects.toThrow()
  })

  it('a truncated blob is rejected before it reaches the cipher', async () => {
    const key = await vaultKey()
    const encrypted = await encryptFile(fileOf('a.bin', '', randomBytes(64)), key)
    await expect(
      decryptAttachment(encrypted.blob.slice(0, 8), encrypted.encKey, encrypted.encName, key),
    ).rejects.toThrow(/too short/i)
  })

  it('an unreadable name degrades to a placeholder instead of throwing', async () => {
    // One corrupt row must not take down the whole item view — the list still has to
    // render so the user can delete the bad file.
    const key = await vaultKey()
    const result = await decryptAttachmentName('v1.AAAA.BBBB', key)
    expect(result.name).toBe('Unreadable file')
  })
})

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [512, '512 B'],
    [2048, '2 KB'],
    [1024 * 1024 * 2.5, '2.5 MB'],
    [1024 * 1024 * 1024, '1.00 GB'],
  ])('%i → %s', (input, expected) => {
    expect(formatBytes(input)).toBe(expected)
  })

  it('does not print NaN', () => {
    expect(formatBytes(Number.NaN)).toBe('—')
  })
})
