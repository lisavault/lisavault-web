import { readFileSync } from 'node:fs'
import { describe, expect, it, beforeAll } from 'vitest'

import {
  changeMasterPassword,
  completeRecovery,
  computeAuthHash,
  createAccountKeys,
  decryptJson,
  encryptJson,
  encryptText,
  unlockVaultKey,
  type KdfParams,
} from '../src/lib/crypto'
import { CipherType, type CipherData } from '../src/types/vault'

/**
 * End-to-end test against a REAL running server.
 *
 * ⚠️  Requires a throwaway server + database. Never point this at production.
 *
 * Start a LisaVault API server on a scratch database, with its log written to a file, then:
 *
 *   BITSAVER_E2E=1 BITSAVER_E2E_API=http://localhost:<port>/api/v1/bitsaver/ \
 *     BITSAVER_E2E_LOG=<server log file> npx vitest run e2e/flow.e2e.test.ts
 *
 * The test reads the emailed sign-up code from that log, so the server must log mail
 * instead of sending it.
 *
 * This exercises the actual client crypto module against the actual API, so it proves
 * the two halves agree — the thing unit tests on either side cannot show.
 *
 * It also asserts the property the whole product rests on: that nothing crossing the
 * wire contains a plaintext secret.
 */

const API = process.env.BITSAVER_E2E_API ?? 'http://localhost:3099/api/v1/bitsaver/'
const SERVER_LOG = process.env.BITSAVER_E2E_LOG ?? '/tmp/bitsaver-server.log'

// .test is a reserved TLD, so SES cannot deliver here even if credentials are present.
// The server then falls back to logging the code, which is how we read it.
const EMAIL = `e2e-${Date.now()}@bitsaver.test`
const PASSWORD = 'correct horse battery staple 42'
const NEW_PASSWORD = 'a second entirely different passphrase'

// Real Argon2id defaults are ~500ms each and this test derives many times over.
const KDF: KdfParams = { type: 'argon2id', iterations: 2, memory: 32768, parallelism: 2 }

/** Everything sent to the server this run, so we can assert on it at the end. */
const sentBodies: string[] = []

async function call<T>(path: string, body?: unknown, token?: string): Promise<T> {
  const payload = body === undefined ? undefined : JSON.stringify(body)
  if (payload) sentBodies.push(payload)

  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: payload,
  })

  const text = await response.text()
  if (!response.ok) {
    throw new Error(`${path} → ${response.status}: ${text}`)
  }
  return JSON.parse(text) as T
}

/**
 * Pull the most recent emailed code for this address out of the dev-mail banner.
 *
 * The banner is multi-line:
 *     to     : someone@example.test
 *     signup code 123456
 * so this matches the address and the code on the following line. Keep in step with
 * `deliver()` in the server's bitsaver mail.service.js.
 */
function readCodeFromLog(kind: 'signup' | 'recovery'): string {
  const log = readFileSync(SERVER_LOG, 'utf8')
  const escapedEmail = EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`to\\s*:\\s*${escapedEmail}\\s*\\n\\s*${kind} code (\\d{6})`, 'g')
  const matches = [...log.matchAll(pattern)]
  if (!matches.length) {
    throw new Error(
      `No ${kind} code found for ${EMAIL} in ${SERVER_LOG}. ` +
        'Is the server running in development mode with dev-mail fallback?',
    )
  }
  return matches[matches.length - 1][1]
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe.runIf(process.env.BITSAVER_E2E)('end-to-end: signup → vault → recovery', () => {
  let accessToken = ''
  let vaultKey: CryptoKey
  let protectedSymmetricKey = ''
  let recoveryCode = ''
  let recoveryWrapped = ''
  let cipherId = ''

  beforeAll(async () => {
    const health = await fetch(`${API}billing/plans`).catch(() => null)
    if (!health?.ok) {
      throw new Error(`No server at ${API}. See the header comment in this file.`)
    }
  })

  it('serves the public plan catalogue', async () => {
    const { plans } = await call<{ plans: { id: string }[] }>('billing/plans')
    expect(plans.map((plan) => plan.id)).toContain('free')
  })

  it('does not leak whether an account exists (prelogin)', async () => {
    const unknown = await call<{ kdf: KdfParams }>('auth/prelogin', {
      email: 'definitely-not-registered@bitsaver.test',
    })
    // Defaults returned for an unknown address, indistinguishable from a real account.
    expect(unknown.kdf.type).toBe('argon2id')
  })

  it('registers: emails a code, verifies it, creates the account with client-side keys', async () => {
    await call('auth/register/start', { email: EMAIL })
    await sleep(300) // let the dev-mail line flush to the log

    const code = readCodeFromLog('signup')
    expect(code).toMatch(/^\d{6}$/)

    const { registrationToken } = await call<{ registrationToken: string }>(
      'auth/register/verify',
      { email: EMAIL, code },
    )

    // ALL key generation happens here, in "the browser".
    const account = await createAccountKeys(EMAIL, PASSWORD, KDF)
    recoveryCode = account.recoveryCode
    vaultKey = account.vaultKey
    protectedSymmetricKey = account.protectedSymmetricKey

    const session = await call<{ accessToken: string; profile: { email: string } }>(
      'auth/register/complete',
      {
        registrationToken,
        authHash: account.authHash,
        kdf: account.kdf,
        protectedSymmetricKey: account.protectedSymmetricKey,
        protectedSymmetricKeyRecovery: account.protectedSymmetricKeyRecovery,
        recoveryVerifier: account.recoveryVerifier,
        publicKey: account.publicKey,
        protectedPrivateKey: account.protectedPrivateKey,
        masterPasswordHint: 'the usual one',
      },
    )

    accessToken = session.accessToken
    expect(session.profile.email).toBe(EMAIL)
    expect(recoveryCode).toMatch(/^BS1-/)
  })

  it('refuses a second account on the same email', async () => {
    // Registration must not silently create a duplicate. Assert the property that
    // matters (an indistinguishable "sent") rather than the exact response shape —
    // the endpoint also reports mail-transport health, which is not what's under test.
    await expect(call('auth/register/start', { email: EMAIL })).resolves.toMatchObject({
      sent: true,
    })
    // ...but no code is issued, so verify cannot succeed.
    await expect(
      call('auth/register/verify', { email: EMAIL, code: '000000' }),
    ).rejects.toThrow(/400/)
  })

  it('stores an item as ciphertext the server cannot read', async () => {
    const item: CipherData = {
      name: 'HDFC NetBanking',
      notes: 'joint account',
      fields: [{ name: 'customer id', value: 'CUST-99812', type: 'hidden' }],
      login: {
        username: 'aditi.sharma',
        password: 'S3cr3t-Bank-Pass!',
        totp: 'JBSWY3DPEHPK3PXP',
        uris: [{ uri: 'https://netbanking.hdfcbank.com' }],
      },
    }

    const encrypted = await encryptJson(item, vaultKey)
    const { cipher } = await call<{ cipher: { id: string; data: string } }>(
      'vault/ciphers',
      { type: CipherType.Login, data: encrypted },
      accessToken,
    )
    cipherId = cipher.id

    // What came back is the blob we sent — no plaintext anywhere in it.
    expect(cipher.data).toMatch(/^v1\./)
    expect(cipher.data).not.toContain('HDFC')
    expect(cipher.data).not.toContain('aditi')
    expect(cipher.data).not.toContain('S3cr3t')
  })

  it('creates a folder whose name is also encrypted', async () => {
    const { folder } = await call<{ folder: { id: string; name: string } }>(
      'vault/folders',
      { name: await encryptText('Banking', vaultKey) },
      accessToken,
    )
    expect(folder.name).toMatch(/^v1\./)
    expect(folder.name).not.toContain('Banking')
  })

  it('syncs and decrypts the vault back to exactly what went in', async () => {
    const response = await fetch(`${API}vault/sync`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const sync = (await response.json()) as {
      ciphers: { id: string; data: string }[]
      folders: { name: string }[]
    }

    const stored = sync.ciphers.find((c) => c.id === cipherId)!
    const decrypted = await decryptJson<CipherData>(stored.data, vaultKey)

    expect(decrypted.name).toBe('HDFC NetBanking')
    expect(decrypted.login?.password).toBe('S3cr3t-Bank-Pass!')
    expect(decrypted.login?.totp).toBe('JBSWY3DPEHPK3PXP')
    expect(decrypted.fields[0].value).toBe('CUST-99812')
    expect(sync.folders).toHaveLength(1)
  })

  it('signs in with the master password and unwraps the same vault key', async () => {
    const { kdf } = await call<{ kdf: KdfParams }>('auth/prelogin', { email: EMAIL })
    const authHash = await computeAuthHash(EMAIL, PASSWORD, kdf)

    const session = await call<{
      accessToken: string
      keys: { protectedSymmetricKey: string }
    }>('auth/login', { email: EMAIL, authHash })

    const unlocked = await unlockVaultKey(
      EMAIL,
      PASSWORD,
      session.keys.protectedSymmetricKey,
      kdf,
    )

    // Prove it's the same key by reading back the item stored earlier.
    const response = await fetch(`${API}vault/ciphers/${cipherId}`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
    const { cipher } = (await response.json()) as { cipher: { data: string } }
    const decrypted = await decryptJson<CipherData>(cipher.data, unlocked)
    expect(decrypted.login?.password).toBe('S3cr3t-Bank-Pass!')

    accessToken = session.accessToken
  })

  it('rejects a wrong master password', async () => {
    const { kdf } = await call<{ kdf: KdfParams }>('auth/prelogin', { email: EMAIL })
    const wrongHash = await computeAuthHash(EMAIL, 'not the password', kdf)
    await expect(call('auth/login', { email: EMAIL, authHash: wrongHash })).rejects.toThrow(/401/)
  })

  it('changes the master password without touching stored ciphertext', async () => {
    // Capture the exact stored blob before the change.
    const before = await fetch(`${API}vault/ciphers/${cipherId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const { cipher: beforeCipher } = (await before.json()) as { cipher: { data: string } }

    const result = await changeMasterPassword(
      EMAIL,
      PASSWORD,
      NEW_PASSWORD,
      protectedSymmetricKey,
      KDF,
    )

    const changed = await call<{ accessToken: string }>(
      'account/password',
      {
        currentAuthHash: result.currentAuthHash,
        newAuthHash: result.authHash,
        kdf: result.kdf,
        protectedSymmetricKey: result.protectedSymmetricKey,
        protectedSymmetricKeyRecovery: result.protectedSymmetricKeyRecovery,
        recoveryVerifier: result.recoveryVerifier,
      },
      accessToken,
    )
    accessToken = changed.accessToken
    recoveryCode = result.recoveryCode

    // THE property: the item's ciphertext is byte-identical, and still decrypts.
    const after = await fetch(`${API}vault/ciphers/${cipherId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const { cipher: afterCipher } = (await after.json()) as { cipher: { data: string } }

    expect(afterCipher.data).toBe(beforeCipher.data)
    const decrypted = await decryptJson<CipherData>(afterCipher.data, result.vaultKey)
    expect(decrypted.login?.password).toBe('S3cr3t-Bank-Pass!')
  })

  it('signs in with the new password, and no longer with the old', async () => {
    const { kdf } = await call<{ kdf: KdfParams }>('auth/prelogin', { email: EMAIL })

    const oldHash = await computeAuthHash(EMAIL, PASSWORD, kdf)
    await expect(call('auth/login', { email: EMAIL, authHash: oldHash })).rejects.toThrow(/401/)

    const newHash = await computeAuthHash(EMAIL, NEW_PASSWORD, kdf)
    const session = await call<{
      accessToken: string
      keys: { protectedSymmetricKey: string }
    }>('auth/login', { email: EMAIL, authHash: newHash })

    accessToken = session.accessToken
    protectedSymmetricKey = session.keys.protectedSymmetricKey
  })

  it('recovers the vault with the Recovery Kit', async () => {
    await call('auth/recover/start', { email: EMAIL })
    await sleep(300)
    const code = readCodeFromLog('recovery')

    const { deriveRecoveryMaterial } = await import('../src/lib/crypto')
    const { recoveryVerifier } = await deriveRecoveryMaterial(recoveryCode)

    const verified = await call<{
      recoveryToken: string
      protectedSymmetricKeyRecovery: string
    }>('auth/recover/verify', { email: EMAIL, code, recoveryVerifier })

    recoveryWrapped = verified.protectedSymmetricKeyRecovery

    const RECOVERED_PASSWORD = 'the third and final passphrase'
    const result = await completeRecovery(EMAIL, recoveryCode, recoveryWrapped, RECOVERED_PASSWORD, KDF)

    const session = await call<{ accessToken: string }>('auth/recover/complete', {
      recoveryToken: verified.recoveryToken,
      authHash: result.authHash,
      kdf: result.kdf,
      protectedSymmetricKey: result.protectedSymmetricKey,
      protectedSymmetricKeyRecovery: result.protectedSymmetricKeyRecovery,
      recoveryVerifier: result.recoveryVerifier,
    })

    // The item stored before recovery still decrypts afterwards.
    const response = await fetch(`${API}vault/ciphers/${cipherId}`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
    const { cipher } = (await response.json()) as { cipher: { data: string } }
    const decrypted = await decryptJson<CipherData>(cipher.data, result.vaultKey)

    expect(decrypted.name).toBe('HDFC NetBanking')
    expect(decrypted.login?.password).toBe('S3cr3t-Bank-Pass!')

    accessToken = session.accessToken
  })

  it('rejects a recovery attempt with the wrong kit code', async () => {
    const { generateRecoveryCode, deriveRecoveryMaterial } = await import('../src/lib/crypto')
    await call('auth/recover/start', { email: EMAIL })
    await sleep(300)
    const code = readCodeFromLog('recovery')

    const { recoveryVerifier } = await deriveRecoveryMaterial(generateRecoveryCode())
    await expect(
      call('auth/recover/verify', { email: EMAIL, code, recoveryVerifier }),
    ).rejects.toThrow(/400/)
  })

  it('rejects a token minted for a different app', async () => {
    // A token that is validly signed but was minted for another purpose must not open a
    // vault. It must be VALIDLY signed: a bad signature is a stale credential and answers
    // 401 (refresh-and-replay), which would not test the scope check at all. The signing
    // secret is the one the test server is started with.
    const { createHmac } = await import('node:crypto')
    const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
    const claims = Buffer.from(
      JSON.stringify({ app: 'some-other-app', uid: '0'.repeat(24), iat: Math.floor(Date.now() / 1000) }),
    ).toString('base64url')
    const sig = createHmac('sha256', process.env.BITSAVER_E2E_JWT_SECRET ?? 'e2e-secret')
      .update(`${head}.${claims}`)
      .digest('base64url')
    const foreign = `${head}.${claims}.${sig}`

    const response = await fetch(`${API}vault/sync`, {
      headers: { Authorization: `Bearer ${foreign}` },
    })
    expect(response.status).toBe(403)
  })

  it('never sent a plaintext secret over the wire', () => {
    // The single most important assertion in this file: scan everything this test
    // transmitted for values that must never leave the browser.
    const everything = sentBodies.join('\n')

    expect(everything).not.toContain(PASSWORD)
    expect(everything).not.toContain(NEW_PASSWORD)
    expect(everything).not.toContain('S3cr3t-Bank-Pass!')
    expect(everything).not.toContain('CUST-99812')
    expect(everything).not.toContain('JBSWY3DPEHPK3PXP')
    expect(everything).not.toContain('HDFC NetBanking')
    expect(everything).not.toContain('netbanking.hdfcbank.com')
    // The recovery code itself must never be transmitted — only its HKDF verifier.
    expect(everything).not.toContain(recoveryCode)
  })
})
