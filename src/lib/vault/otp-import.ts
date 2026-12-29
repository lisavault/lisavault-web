import { parseTotpInput } from '@/lib/crypto/totp'
import { CipherType, type CipherData, type DecryptedCipher } from '@/types/vault'

/**
 * Bring authenticator codes in from a QR code.
 *
 * Two kinds of QR exist:
 *   otpauth://totp/Issuer:account?secret=…      what a website shows when you turn on
 *                                               two-step login — one code
 *   otpauth-migration://offline?data=…          Google Authenticator's "Transfer accounts"
 *                                               export — many codes, as a protobuf
 *
 * Everything here is pure text → data. Reading the picture is someone else's job
 * (`qr-image.ts` on the web, the camera on Android), so this file tests without one.
 *
 * 🔴 Mirrored in Android's `security/OtpImport.kt`. Both tests pin the same inputs and the
 * same expected output, including the exact string stored on the item — a code imported on
 * one platform must generate the same digits on the other. iOS must match both.
 *
 * Deliberately lenient about the label: real QR codes carry raw spaces, `+`, and `%` that
 * is not an escape. A strict URL parser turns those into "not a valid code".
 */

export interface OtpEntry {
  issuer: string
  account: string
  /** Base32, upper case, no padding or spaces. */
  secret: string
  digits: number
  period: number
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512'
}

export interface OtpImportResult {
  entries: OtpEntry[]
  /** Counter-based (HOTP) or unreadable entries — we only do time-based codes. */
  skipped: number
  /** Google splits a big export over several QR codes: "2 of 3". Null otherwise. */
  batch: { index: number; size: number } | null
}

const safeDecode = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    // A bare `%` that is not an escape. Keep the text as it is.
    return value
  }
}

const ALGORITHMS: Record<string, OtpEntry['algorithm']> = {
  SHA1: 'SHA-1',
  'SHA-1': 'SHA-1',
  SHA256: 'SHA-256',
  'SHA-256': 'SHA-256',
  SHA512: 'SHA-512',
  'SHA-512': 'SHA-512',
}

const cleanSecret = (value: string): string | null => {
  const secret = value.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  return /^[A-Z2-7]{8,}$/.test(secret) ? secret : null
}

/** "Issuer:account" → both halves. A label with no colon is all account. */
const splitLabel = (label: string): [string, string] => {
  const at = label.indexOf(':')
  return at < 0 ? ['', label.trim()] : [label.slice(0, at).trim(), label.slice(at + 1).trim()]
}

/** One `otpauth://` link. `'hotp'` when it is a counter code, null when it is not a code at all. */
export function parseOtpauth(text: string): OtpEntry | 'hotp' | null {
  const match = /^otpauth:\/\/([a-z]+)\/([^?#]*)(?:\?([^#]*))?/i.exec(text.trim())
  if (!match) return null
  const kind = match[1].toLowerCase()
  if (kind === 'hotp') return 'hotp'
  if (kind !== 'totp') return null

  const params = new Map<string, string>()
  for (const pair of (match[3] ?? '').split('&')) {
    const eq = pair.indexOf('=')
    if (eq <= 0) continue
    params.set(pair.slice(0, eq).toLowerCase(), safeDecode(pair.slice(eq + 1).replace(/\+/g, ' ')))
  }

  const secret = cleanSecret(params.get('secret') ?? '')
  if (!secret) return null

  const [labelIssuer, account] = splitLabel(safeDecode(match[2]))
  const digits = Number(params.get('digits'))
  const period = Number(params.get('period'))

  return {
    issuer: (params.get('issuer') ?? '').trim() || labelIssuer,
    account,
    secret,
    digits: Number.isInteger(digits) && digits >= 6 && digits <= 8 ? digits : 6,
    period: Number.isInteger(period) && period > 0 && period <= 300 ? period : 30,
    algorithm: ALGORITHMS[(params.get('algorithm') ?? '').toUpperCase()] ?? 'SHA-1',
  }
}

// ── Google Authenticator export (protobuf, read by hand: five field types) ──────────

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function bytesToBase32(bytes: Uint8Array): string {
  let out = ''
  let bits = 0
  let value = 0
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31]
  return out
}

interface ProtoField {
  no: number
  wire: number
  /** Varint fields. */
  int: number
  /** Length-delimited fields. */
  bytes: Uint8Array
}

function readProto(buf: Uint8Array): ProtoField[] {
  const out: ProtoField[] = []
  let pos = 0
  const varint = (): number => {
    let result = 0
    let shift = 0
    for (;;) {
      if (pos >= buf.length) throw new Error('truncated')
      const byte = buf[pos++]
      // Numbers we care about are tiny; multiply so a long counter cannot go negative.
      if (shift < 49) result += (byte & 0x7f) * 2 ** shift
      shift += 7
      if (!(byte & 0x80)) return result
    }
  }
  while (pos < buf.length) {
    const tag = varint()
    const field: ProtoField = { no: Math.floor(tag / 8), wire: tag & 7, int: 0, bytes: new Uint8Array() }
    if (field.wire === 0) field.int = varint()
    else if (field.wire === 1) pos += 8
    else if (field.wire === 5) pos += 4
    else if (field.wire === 2) {
      const length = varint()
      if (pos + length > buf.length) throw new Error('truncated')
      field.bytes = buf.subarray(pos, pos + length)
      pos += length
    } else throw new Error('unsupported')
    out.push(field)
  }
  return out
}

function parseMigration(text: string): OtpImportResult | null {
  const match = /^otpauth-migration:\/\/offline\/?\?(.*)$/i.exec(text.trim())
  if (!match) return null
  const raw = match[1]
    .split('&')
    .find((p) => p.toLowerCase().startsWith('data='))
    ?.slice(5)
  if (!raw) return null

  let bytes: Uint8Array
  try {
    // A `+` in base64 arrives either escaped (%2B) or as itself; never as a space we want.
    const b64 = safeDecode(raw).replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/')
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  } catch {
    return null
  }

  const utf8 = new TextDecoder()
  const result: OtpImportResult = { entries: [], skipped: 0, batch: null }
  let batchSize = 0
  let batchIndex = 0

  try {
    for (const field of readProto(bytes)) {
      if (field.no === 3 && field.wire === 0) batchSize = field.int
      if (field.no === 4 && field.wire === 0) batchIndex = field.int
      if (field.no !== 1 || field.wire !== 2) continue

      let secret = ''
      let name = ''
      let issuer = ''
      let algorithm = 0
      let digits = 0
      let type = 0
      for (const f of readProto(field.bytes)) {
        if (f.no === 1 && f.wire === 2) secret = bytesToBase32(f.bytes)
        if (f.no === 2 && f.wire === 2) name = utf8.decode(f.bytes)
        if (f.no === 3 && f.wire === 2) issuer = utf8.decode(f.bytes)
        if (f.no === 4 && f.wire === 0) algorithm = f.int
        if (f.no === 5 && f.wire === 0) digits = f.int
        if (f.no === 6 && f.wire === 0) type = f.int
      }

      // type 1 = HOTP. algorithm 4 = MD5, which nothing here generates.
      if (type === 1 || algorithm === 4 || !cleanSecret(secret)) {
        result.skipped++
        continue
      }
      const [labelIssuer, account] = splitLabel(name)
      result.entries.push({
        issuer: issuer.trim() || labelIssuer,
        account,
        secret,
        digits: digits === 2 ? 8 : 6,
        period: 30,
        algorithm: algorithm === 2 ? 'SHA-256' : algorithm === 3 ? 'SHA-512' : 'SHA-1',
      })
    }
  } catch {
    return null
  }

  if (batchSize > 1) result.batch = { index: batchIndex + 1, size: batchSize }
  return result
}

/** Whatever a QR code said. Null when it is not an authenticator code at all. */
export function parseOtpQr(text: string): OtpImportResult | null {
  const migration = parseMigration(text)
  if (migration) return migration

  const single = parseOtpauth(text)
  if (single === null) return null
  return single === 'hotp'
    ? { entries: [], skipped: 1, batch: null }
    : { entries: [single], skipped: 0, batch: null }
}

/**
 * What goes in the item's "Authenticator key" field. The bare secret when the code is the
 * ordinary kind (6 digits, 30 seconds, SHA-1) — otherwise a full link, because digits,
 * period and algorithm would be lost and the codes would simply be wrong.
 */
export function otpStorageValue(entry: OtpEntry): string {
  if (entry.digits === 6 && entry.period === 30 && entry.algorithm === 'SHA-1') return entry.secret
  const label = entry.issuer ? `${entry.issuer}:${entry.account}` : entry.account
  const query = [
    `secret=${entry.secret}`,
    entry.issuer ? `issuer=${encodeURIComponent(entry.issuer)}` : '',
    `algorithm=${entry.algorithm.replace('-', '')}`,
    `digits=${entry.digits}`,
    `period=${entry.period}`,
  ].filter(Boolean)
  return `otpauth://totp/${encodeURIComponent(label)}?${query.join('&')}`
}

export const otpItemName = (entry: OtpEntry): string => entry.issuer || entry.account || 'Authenticator code'

// ── deciding where each code goes ──────────────────────────────────────────────

export type OtpTarget =
  /** Goes onto a login you already have (same name, no code yet). */
  | { kind: 'existing'; cipherId: string; name: string }
  | { kind: 'new' }
  /** This exact key is already in the vault. Offered unticked. */
  | { kind: 'duplicate'; name: string }

export interface OtpPlanRow {
  entry: OtpEntry
  target: OtpTarget
}

const storedSecret = (totp: string | undefined | null): string | null => {
  if (!totp) return null
  const parsed = parseTotpInput(totp)
  return parsed ? cleanSecret(parsed.secret) : null
}

/**
 * A code joins an existing login only when exactly one live login has the issuer's name
 * and no code of its own. Two "Google" logins → a new item, never a guess.
 */
export function planOtpImport(entries: OtpEntry[], ciphers: DecryptedCipher[]): OtpPlanRow[] {
  const logins = ciphers.filter((c) => !c.deletedAt && c.type === CipherType.Login && c.data.login && !c.decryptError)
  const taken = new Set<string>()
  const seen = new Set<string>()

  return entries.map((entry) => {
    const holder = logins.find((c) => storedSecret(c.data.login!.totp) === entry.secret)
    if (holder) return { entry, target: { kind: 'duplicate', name: holder.data.name || 'Untitled' } }
    if (seen.has(entry.secret)) return { entry, target: { kind: 'duplicate', name: otpItemName(entry) } }
    seen.add(entry.secret)

    const wanted = entry.issuer.trim().toLowerCase()
    const matches = wanted
      ? logins.filter(
          (c) => !taken.has(c.id) && !c.data.login!.totp?.trim() && c.data.name.trim().toLowerCase() === wanted,
        )
      : []
    if (matches.length === 1) {
      taken.add(matches[0].id)
      return { entry, target: { kind: 'existing', cipherId: matches[0].id, name: matches[0].data.name } }
    }
    return { entry, target: { kind: 'new' } }
  })
}

/** The body of a new login made from a scanned code. */
export const otpNewItemData = (entry: OtpEntry): CipherData => ({
  name: otpItemName(entry),
  notes: '',
  fields: [],
  login: { username: entry.account, password: '', totp: otpStorageValue(entry), uris: [{ uri: '' }] },
})
