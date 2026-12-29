import { bytesToHex, utf8ToBytes } from '@/lib/crypto'
import { vaultApi } from '@/lib/api/endpoints'

/**
 * Breach checking against Have I Been Pwned, using k-anonymity.
 *
 * ── how a password is checked without revealing it ──────────────
 *
 *   1. SHA-1 the password locally.                    → 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
 *   2. Send ONLY the first five hex characters.       → 5BAA6
 *   3. HIBP returns every suffix under that prefix.   → ~800 hashes
 *   4. Match locally.
 *
 * HIBP sees a prefix shared by hundreds of thousands of distinct passwords, and never
 * the password, the full hash, or which account it belongs to. This is a well-studied
 * construction, not something we invented.
 *
 * SHA-1 here is not a security choice — it is the format HIBP publishes. It is used
 * purely as a lookup key against a public dataset, never to protect anything.
 *
 * The request goes straight from the browser to HIBP (they send CORS headers), so our
 * server is not in the loop at all. The proxy is only a fallback for networks that
 * block third-party requests, and even then only ever sees the 5-character prefix.
 */

const HIBP_URL = 'https://api.pwnedpasswords.com/range/'

/** Results are cached for the session — a health scan checks the same password once. */
const cache = new Map<string, number>()

async function sha1Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', utf8ToBytes(value) as BufferSource)
  return bytesToHex(new Uint8Array(digest)).toUpperCase()
}

function countInRange(body: string, suffix: string): number {
  for (const line of body.split('\n')) {
    const [hashSuffix, count] = line.trim().split(':')
    if (hashSuffix === suffix) return Number(count) || 0
  }
  return 0
}

/**
 * How many times this password appears in known breaches. 0 means "not found",
 * and null means the check could not be completed — which must never be shown as
 * "safe".
 */
export async function checkBreached(password: string): Promise<number | null> {
  if (!password) return 0

  const hash = await sha1Hex(password)
  const prefix = hash.slice(0, 5)
  const suffix = hash.slice(5)

  const cached = cache.get(hash)
  if (cached !== undefined) return cached

  // Straight to HIBP first — nothing of ours touches the request.
  try {
    const response = await fetch(`${HIBP_URL}${prefix}`, {
      headers: { 'Add-Padding': 'true' },
    })
    if (response.ok) {
      const count = countInRange(await response.text(), suffix)
      cache.set(hash, count)
      return count
    }
  } catch {
    // Blocked by an extension, a corporate proxy, or offline — fall through.
  }

  // Fallback via our server. Still k-anonymous: it sees five hex characters.
  try {
    const body = await vaultApi.hibpRange(prefix)
    const count = countInRange(body, suffix)
    cache.set(hash, count)
    return count
  } catch {
    return null
  }
}

/** Check many passwords with limited concurrency, so a big vault doesn't flood HIBP. */
export async function checkBreachedBatch(
  passwords: string[],
  concurrency = 6,
  onProgress?: (done: number, total: number) => void,
): Promise<Map<string, number | null>> {
  const unique = [...new Set(passwords.filter(Boolean))]
  const results = new Map<string, number | null>()
  let completed = 0

  const queue = [...unique]
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (;;) {
      const password = queue.shift()
      if (password === undefined) return
      results.set(password, await checkBreached(password))
      completed += 1
      onProgress?.(completed, unique.length)
    }
  })

  await Promise.all(workers)
  return results
}

export const formatBreachCount = (count: number): string =>
  count >= 1000000
    ? `${(count / 1000000).toFixed(1)}M`
    : count >= 1000
      ? `${Math.round(count / 1000)}k`
      : String(count)
