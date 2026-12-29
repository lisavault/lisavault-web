import {
  decryptBytes,
  encryptBytes,
  importAesKey,
  randomBytes,
  type EncString,
} from '@/lib/crypto'

/**
 * Attachment encryption.
 *
 * Three separately-encrypted pieces per file, and the split is the whole design:
 *
 *   the bytes  AES-256-GCM under a NEW random 256-bit key, one per file. Stored raw as
 *              `[12-byte IV][ciphertext]` — not base64, not an EncString, because a
 *              25 MB file would become 33 MB on the wire and in memory for nothing.
 *
 *   the key    that per-file key, wrapped under the vault key, as an EncString.
 *              A per-file key costs 32 bytes and buys the ability to share one
 *              attachment later without handing over the vault key. Retrofitting it
 *              afterwards would mean re-encrypting every file anyone had stored.
 *
 *   the name   filename AND mime type, encrypted under the vault key.
 *              The filename is the most revealing thing a file carries —
 *              "passport-scan.pdf", "hdfc-statement-march.pdf" — and leaving it in the
 *              clear would tell the server more than the item's own title does.
 *
 * The server sees three opaque values and a byte count. That is the entire disclosure.
 */

const IV_BYTES = 12

interface FileMeta {
  /** Filename. */
  n: string
  /** Mime type, so the download is handed back with the right type. */
  t: string
}

export interface EncryptedAttachment {
  /** `[IV][ciphertext]`, ready to PUT as application/octet-stream. */
  blob: Uint8Array
  encName: EncString
  encKey: EncString
}

/**
 * Encrypt a file for upload.
 *
 * The whole file is read into memory. That is fine at the 25 MB cap and deliberately
 * not built for more: streaming AES-GCM means chunking with per-chunk tags, a container
 * format, and a decryption path that can fail halfway — a lot of surface for a password
 * manager whose attachments are passports and licence keys, not video.
 */
export async function encryptFile(
  file: File,
  vaultKey: CryptoKey,
): Promise<EncryptedAttachment> {
  const plaintext = new Uint8Array(await file.arrayBuffer())

  const rawFileKey = randomBytes(32)
  const fileKey = await importAesKey(rawFileKey)

  const iv = randomBytes(IV_BYTES)
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      fileKey,
      plaintext as BufferSource,
    ),
  )

  const blob = new Uint8Array(iv.length + ciphertext.length)
  blob.set(iv, 0)
  blob.set(ciphertext, iv.length)

  const meta: FileMeta = { n: file.name, t: file.type || 'application/octet-stream' }

  return {
    blob,
    encName: await encryptBytes(new TextEncoder().encode(JSON.stringify(meta)), vaultKey),
    // Wrapped AFTER the file is encrypted, so a failure above never leaves a key
    // stored for ciphertext that does not exist.
    encKey: await encryptBytes(rawFileKey, vaultKey),
  }
}

/** The filename and type, without downloading the file. Used to render the list. */
export async function decryptAttachmentName(
  encName: EncString,
  vaultKey: CryptoKey,
): Promise<{ name: string; type: string }> {
  try {
    const meta = JSON.parse(
      new TextDecoder().decode(await decryptBytes(encName, vaultKey)),
    ) as FileMeta
    return { name: meta.n || 'Untitled', type: meta.t || 'application/octet-stream' }
  } catch {
    // A name that will not decrypt is a corrupt or foreign record. Show something
    // neutral rather than throwing and taking the whole item view down with it.
    return { name: 'Unreadable file', type: 'application/octet-stream' }
  }
}

/** Decrypt a downloaded blob back into a File the browser can save. */
export async function decryptAttachment(
  blob: Uint8Array,
  encKey: EncString,
  encName: EncString,
  vaultKey: CryptoKey,
): Promise<File> {
  if (blob.length < IV_BYTES + 16) {
    throw new Error('That file is too short to be a valid attachment.')
  }

  const rawFileKey = await decryptBytes(encKey, vaultKey)
  const fileKey = await importAesKey(rawFileKey)

  const iv = blob.slice(0, IV_BYTES)
  const ciphertext = blob.slice(IV_BYTES)

  let plaintext: ArrayBuffer
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      fileKey,
      ciphertext as BufferSource,
    )
  } catch {
    // GCM is authenticated, so this means the bytes were altered or truncated —
    // not that the password is wrong. Say which.
    throw new Error('This file could not be decrypted. It may be damaged.')
  }

  const { name, type } = await decryptAttachmentName(encName, vaultKey)
  return new File([plaintext], name, { type })
}

/** "2.4 MB" — used by the storage meter and every file row. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}
