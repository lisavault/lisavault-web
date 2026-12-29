import { rfc4648Base32ToBytes } from './encoding'

/**
 * TOTP (RFC 6238) — the built-in authenticator.
 *
 * For most people the alternative is a separate authenticator app whose codes vanish
 * when they lose the phone. Storing the seed in an already-encrypted, already-backed-up,
 * already-recoverable vault is strictly better for that user.
 *
 * (The tradeoff is real and worth stating plainly in the UI: seed and password in one
 * place means one compromise instead of two. Which is why account 2FA on LisaVault
 * itself should live in a *different* app — the Settings screen says so.)
 *
 * Implemented on WebCrypto HMAC, no dependency. About sixty lines, and the spec has
 * not moved since 2011.
 */

export interface TotpConfig {
  secret: string // base32, RFC 4648
  digits: number
  period: number
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512'
  issuer?: string
  account?: string
}

export const DEFAULT_TOTP: Omit<TotpConfig, 'secret'> = {
  digits: 6,
  period: 30,
  algorithm: 'SHA-1', // what virtually every issuer actually uses
}

const ALGORITHM_MAP: Record<string, TotpConfig['algorithm']> = {
  SHA1: 'SHA-1',
  SHA256: 'SHA-256',
  SHA512: 'SHA-512',
  'SHA-1': 'SHA-1',
  'SHA-256': 'SHA-256',
  'SHA-512': 'SHA-512',
}

/**
 * Accepts either a bare base32 secret or a full otpauth:// URI (what QR codes encode),
 * so a user can paste whatever their bank gave them.
 */
export function parseTotpInput(input: string): TotpConfig | null {
  const raw = input.trim()
  if (!raw) return null

  if (!raw.toLowerCase().startsWith('otpauth://')) {
    const secret = raw.replace(/\s/g, '')
    if (!/^[A-Za-z2-7=]+$/.test(secret) || secret.length < 8) return null
    return { secret, ...DEFAULT_TOTP }
  }

  try {
    const url = new URL(raw)
    const params = url.searchParams
    const secret = (params.get('secret') ?? '').replace(/\s/g, '')
    if (!secret) return null

    // otpauth://totp/Issuer:account@example.com?issuer=Issuer&...
    const label = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
    const [labelIssuer, labelAccount] = label.includes(':') ? label.split(':') : ['', label]

    return {
      secret,
      digits: Number(params.get('digits')) || DEFAULT_TOTP.digits,
      period: Number(params.get('period')) || DEFAULT_TOTP.period,
      algorithm: ALGORITHM_MAP[(params.get('algorithm') ?? '').toUpperCase()] ?? 'SHA-1',
      issuer: params.get('issuer') ?? labelIssuer ?? undefined,
      account: labelAccount || undefined,
    }
  } catch {
    return null
  }
}

/** The current code, plus how long it stays valid. */
export async function generateTotp(
  config: TotpConfig,
  atMs: number = Date.now(),
): Promise<{ code: string; secondsRemaining: number; progress: number }> {
  const period = config.period || 30
  const counter = Math.floor(atMs / 1000 / period)
  const code = await hotp(config, counter)

  const elapsed = (atMs / 1000) % period
  return {
    code,
    secondsRemaining: Math.ceil(period - elapsed),
    progress: elapsed / period,
  }
}

/** HOTP (RFC 4226) — TOTP is this, with the counter derived from the clock. */
async function hotp(config: TotpConfig, counter: number): Promise<string> {
  const keyBytes = rfc4648Base32ToBytes(config.secret)

  // Counter as a big-endian 64-bit integer.
  const counterBytes = new Uint8Array(8)
  let value = counter
  for (let i = 7; i >= 0; i -= 1) {
    counterBytes[i] = value & 0xff
    value = Math.floor(value / 256)
  }

  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: config.algorithm },
    false,
    ['sign'],
  )
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, counterBytes as BufferSource),
  )

  // Dynamic truncation: the low nibble of the last byte picks the 4-byte window.
  const offset = mac[mac.length - 1] & 0x0f
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff)

  const digits = config.digits || 6
  return String(binary % 10 ** digits).padStart(digits, '0')
}

/** "123456" → "123 456", so it can be read aloud and typed without losing your place. */
export const formatTotpCode = (code: string): string =>
  code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code.replace(/(.{4})/g, '$1 ').trim()
