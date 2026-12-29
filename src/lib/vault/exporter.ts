import { env } from '@/config/env'
import {
  bytesToBase64,
  encryptJson,
  importAesKey,
  hkdf,
  randomBytes,
  wipe,
  deriveMasterKey,
  type KdfParams,
} from '@/lib/crypto'
import { CipherType, type DecryptedCipher, type DecryptedFolder } from '@/types/vault'

/**
 * Exporting the vault.
 *
 * A non-negotiable feature: a password manager that makes leaving hard is holding data
 * hostage. Everything is built here in the browser from already-decrypted items — the
 * server is never asked for, and never sees, an export.
 *
 * Two formats, and the difference matters enormously:
 *
 *   JSON (encrypted)  A password-protected archive. Safe to keep in cloud storage or
 *                     email to yourself. This is the default, and should be.
 *   JSON / CSV (plain) Every password in clear text. Genuinely useful — it's what other
 *                     managers can import — and genuinely dangerous. The UI makes the
 *                     user confirm, and logs the export to the security log.
 */

export type ExportFormat = 'json-encrypted' | 'json' | 'csv'

interface ExportItem {
  type: CipherType
  name: string
  notes: string
  favorite: boolean
  folder: string | null
  fields: { name: string; value: string; type: string }[]
  login?: { username: string; password: string; totp: string; uris: string[] }
  card?: Record<string, string>
  identity?: Record<string, string>
  createdAt: string
}

const buildItems = (
  ciphers: DecryptedCipher[],
  folders: DecryptedFolder[],
): ExportItem[] => {
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]))

  return ciphers
    .filter((cipher) => !cipher.deletedAt)
    .map((cipher) => ({
      type: cipher.type,
      name: cipher.data.name,
      notes: cipher.data.notes,
      favorite: cipher.favorite,
      folder: cipher.folderId ? (folderNames.get(cipher.folderId) ?? null) : null,
      fields: cipher.data.fields,
      login: cipher.data.login
        ? {
            username: cipher.data.login.username,
            password: cipher.data.login.password,
            totp: cipher.data.login.totp ?? '',
            uris: cipher.data.login.uris.map((uri) => uri.uri).filter(Boolean),
          }
        : undefined,
      card: cipher.data.card as unknown as Record<string, string> | undefined,
      identity: cipher.data.identity as unknown as Record<string, string> | undefined,
      createdAt: cipher.createdAt,
    }))
}

/** Plain JSON — the format our own importer and Bitwarden's both understand. */
export function exportJson(ciphers: DecryptedCipher[], folders: DecryptedFolder[]): string {
  return JSON.stringify(
    {
      source: env.brandName,
      encrypted: false,
      exportedAt: new Date().toISOString(),
      folders: folders.map((folder) => ({ id: folder.id, name: folder.name })),
      items: buildItems(ciphers, folders),
    },
    null,
    2,
  )
}

/**
 * CSV, in the column layout other managers expect on import.
 * Logins only — CSV has no sensible representation for cards and identities, and
 * silently flattening them would lose data without telling anyone.
 */
export function exportCsv(ciphers: DecryptedCipher[], folders: DecryptedFolder[]): string {
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]))
  const escape = (value: string) => `"${(value ?? '').replace(/"/g, '""')}"`

  const rows = [['folder', 'favorite', 'type', 'name', 'notes', 'fields', 'login_uri', 'login_username', 'login_password', 'login_totp']]

  for (const cipher of ciphers) {
    if (cipher.deletedAt || cipher.type !== CipherType.Login) continue
    const login = cipher.data.login
    rows.push([
      cipher.folderId ? (folderNames.get(cipher.folderId) ?? '') : '',
      cipher.favorite ? '1' : '',
      'login',
      cipher.data.name,
      cipher.data.notes,
      cipher.data.fields.map((field) => `${field.name}: ${field.value}`).join('\n'),
      login?.uris[0]?.uri ?? '',
      login?.username ?? '',
      login?.password ?? '',
      login?.totp ?? '',
    ])
  }

  return rows.map((row) => row.map(escape).join(',')).join('\n')
}

/**
 * Password-protected export.
 *
 * The archive password is stretched with the same KDF as a master password (Argon2id by
 * default), and the resulting key encrypts the payload with AES-256-GCM. The KDF
 * parameters and salt travel in the file header so it can be opened later without
 * remembering how it was made.
 *
 * The archive password is deliberately separate from the master password: exports get
 * shared, stored on other machines, and kept for years, and one should not unlock the
 * other.
 */
export async function exportEncrypted(
  ciphers: DecryptedCipher[],
  folders: DecryptedFolder[],
  archivePassword: string,
  kdf: KdfParams,
): Promise<string> {
  const payload = {
    folders: folders.map((folder) => ({ id: folder.id, name: folder.name })),
    items: buildItems(ciphers, folders),
  }

  // A random salt per export, carried in the header. Using the account email here
  // instead would make two exports of the same vault trivially linkable.
  const salt = randomBytes(16)
  const saltB64 = bytesToBase64(salt)

  const derived = await deriveMasterKey(archivePassword, `export:${saltB64}`, kdf)
  // ⚠️ PROTOCOL CONSTANT, NOT BRANDING. This is the HKDF domain for encrypted export
  // files. Renaming it with the product would make every previously exported archive
  // impossible to import — including ones users have already stored as backups.
  const keyBytes = await hkdf(derived, 'bitsaver-export-v1', 32)
  wipe(derived)

  const key = await importAesKey(keyBytes)
  wipe(keyBytes)

  const data = await encryptJson(payload, key)

  return JSON.stringify(
    {
      source: env.brandName,
      encrypted: true,
      format: 'v1',
      exportedAt: new Date().toISOString(),
      kdf: { ...kdf, salt: saltB64 },
      data,
    },
    null,
    2,
  )
}

/** Trigger a download without ever putting the contents on a server. */
export function downloadFile(contents: string, filename: string, mime = 'application/json'): void {
  const blob = new Blob([contents], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export const exportFilename = (format: ExportFormat): string => {
  const stamp = new Date().toISOString().slice(0, 10)
  const extension = format === 'csv' ? 'csv' : 'json'
  const suffix = format === 'json-encrypted' ? '-encrypted' : ''
  return `${env.brandName}-vault-${stamp}${suffix}.${extension}`
}
