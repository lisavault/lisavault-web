import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

import { createAccountKeys, decryptJson, decryptText, encryptJson, encryptText } from '../src/lib/crypto'
import { wipe } from '../src/lib/crypto/encoding'
import {
  createCollectionKey,
  reWrapCollectionKey,
  rotateKeyFor,
  unwrapCollectionKey,
  wrapCollectionKeyFor,
} from '../src/lib/vault/collections'
import { CipherType, type CipherData } from '../src/types/vault'

/**
 * Teams, end to end, with the REAL client crypto against a REAL server (2026-12-28).
 *
 * The unit tests mock the network and the server e2e uses fake wrapped keys, so neither
 * proves the one thing that matters: an admin's browser wraps a folder key, a staff
 * member's browser unwraps it and READS the item, view-only is refused, and after removal
 * plus a re-key the removed person's old key opens nothing new.
 *
 * ⚠️ Throwaway server + database only. Never production.
 *
 * Start a LisaVault API server on a scratch database with Teams open to every account and
 * mail logged to a file instead of sent, then:
 *
 *   BITSAVER_E2E=1 BITSAVER_E2E_API=http://localhost:<port>/api/v1/bitsaver/ \
 *     BITSAVER_E2E_LOG=<server log file> npx vitest run e2e/team.e2e.test.ts
 */

const API = process.env.BITSAVER_E2E_API ?? 'http://localhost:3072/api/v1/bitsaver/'
const SERVER_LOG = process.env.BITSAVER_E2E_LOG ?? '/tmp/lv-team-web.log'
const RUN = Date.now()
const PASSWORD = 'correct horse battery staple 42'
const SECRET = 'GST-portal-Pa55!'
const FOLDER = 'Client: Sharma Traders'

const sentBodies: string[] = []
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function req<T>(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; json: T }> {
  const payload = body === undefined ? undefined : JSON.stringify(body)
  if (payload) sentBodies.push(payload)
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { ...(payload ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: payload,
  })
  const text = await response.text()
  return { status: response.status, json: (text ? JSON.parse(text) : null) as T }
}
const ok = async <T>(method: string, path: string, body?: unknown, token?: string): Promise<T> => {
  const r = await req<T>(method, path, body, token)
  if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status}: ${JSON.stringify(r.json)}`)
  return r.json
}

function codeFor(email: string): string {
  const log = readFileSync(SERVER_LOG, 'utf8')
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const matches = [...log.matchAll(new RegExp(`to\\s*:\\s*${escaped}\\s*\\n\\s*signup code (\\d{6})`, 'g'))]
  if (!matches.length) throw new Error(`No signup code for ${email} in ${SERVER_LOG}`)
  return matches[matches.length - 1][1]
}

interface Person {
  email: string
  token: string
  vaultKey: CryptoKey
  publicKey: string
  protectedPrivateKey: string
  userId: string
}

async function register(name: string): Promise<Person> {
  const email = `${name}-${RUN}@bitsaver.test`
  await ok('POST', 'auth/register/start', { email })
  await sleep(300)
  const { registrationToken } = await ok<{ registrationToken: string }>('POST', 'auth/register/verify', { email, code: codeFor(email) })
  const account = await createAccountKeys(email, PASSWORD)
  const session = await ok<{ accessToken: string; profile: { id: string } }>('POST', 'auth/register/complete', {
    registrationToken,
    authHash: account.authHash,
    kdf: account.kdf,
    protectedSymmetricKey: account.protectedSymmetricKey,
    protectedSymmetricKeyRecovery: account.protectedSymmetricKeyRecovery,
    recoveryVerifier: account.recoveryVerifier,
    publicKey: account.publicKey,
    protectedPrivateKey: account.protectedPrivateKey,
  })
  return {
    email,
    token: session.accessToken,
    vaultKey: account.vaultKey,
    publicKey: account.publicKey,
    protectedPrivateKey: account.protectedPrivateKey,
    userId: session.profile.id,
  }
}

type TeamView = { team: { members: { id: string; userId: string | null; email: string; status: string; publicKey: string | null }[]; folders: { id: string; encryptedKey: string | null }[] } }
type Collections = { collections: { id: string; encryptedKey: string | null; name: string; kind?: string; canEdit?: boolean; keyVersion: number }[] }
type Sync = { ciphers: { id: string; data: string; collectionId: string | null }[] }

describe.runIf(process.env.BITSAVER_E2E)('end-to-end: teams with real crypto', () => {
  let owner: Person
  let staff: Person
  let outsider: Person
  let folderId = ''
  let itemId = ''

  beforeAll(async () => {
    const health = await fetch(`${API}billing/plans`).catch(() => null)
    if (!health?.ok) throw new Error(`No server at ${API}. See the header comment.`)
    owner = await register('owner')
    staff = await register('staff')
    outsider = await register('outsider')
  }, 60000)

  it('owner creates a team and a folder; the folder key is made and wrapped in "the browser"', async () => {
    await ok('POST', 'team', { name: 'Sharma & Associates' }, owner.token)
    const { raw, key } = await createCollectionKey()
    try {
      const view = await ok<TeamView>('POST', 'team/folders', {
        name: await encryptText(FOLDER, key),
        encryptedKey: await wrapCollectionKeyFor(raw, owner.publicKey),
      }, owner.token)
      folderId = view.team.folders[0].id
      const item: CipherData = { name: 'GST portal', login: { username: 'sharma', password: SECRET, uris: [] } } as CipherData
      const saved = await ok<{ cipher: { id: string } }>('POST', 'vault/ciphers', {
        type: CipherType.Login, data: await encryptJson(item, key), collectionId: folderId,
      }, owner.token)
      itemId = saved.cipher.id
    } finally {
      wipe(raw)
    }
    expect(folderId).toBeTruthy()
  })

  it('staff accepts; the owner re-wraps HIS copy of the folder key to the staff member, view-only', async () => {
    await ok('POST', 'team/invite', { email: staff.email, role: 'member' }, owner.token)
    const { invitations } = await ok<{ invitations: { kind: string; id: string }[] }>('GET', 'account/invitations', undefined, staff.token)
    const inv = invitations.find((i) => i.kind === 'team')!
    await ok('POST', `account/invitations/team/${inv.id}/accept`, undefined, staff.token)

    const view = await ok<TeamView>('GET', 'team', undefined, owner.token)
    const member = view.team.members.find((m) => m.email === staff.email)!
    expect(member.publicKey).toBe(staff.publicKey) // released only after consent
    const myCopy = view.team.folders.find((f) => f.id === folderId)!.encryptedKey!
    const wrapped = await reWrapCollectionKey(myCopy, owner.protectedPrivateKey, owner.vaultKey, member.publicKey!)
    await ok('POST', `team/members/${member.id}/confirm`, { keys: [{ collectionId: folderId, encryptedKey: wrapped, canEdit: false }] }, owner.token)
  })

  it('🔴 the staff member’s browser unwraps the folder key and READS the item and the folder name', async () => {
    const { collections } = await ok<Collections>('GET', 'collections', undefined, staff.token)
    const folder = collections.find((c) => c.id === folderId)!
    expect(folder.kind).toBe('team')
    expect(folder.canEdit).toBe(false)
    const key = await unwrapCollectionKey(folder.encryptedKey!, staff.protectedPrivateKey, staff.vaultKey)
    expect(await decryptText(folder.name, key)).toBe(FOLDER)
    const { ciphers } = await ok<Sync>('GET', 'vault/sync', undefined, staff.token)
    const item = ciphers.find((c) => c.id === itemId)!
    expect((await decryptJson<CipherData>(item.data, key)).login?.password).toBe(SECRET)
  })

  it('view-only is enforced by the server, not just hidden', async () => {
    const { collections } = await ok<Collections>('GET', 'collections', undefined, staff.token)
    const key = await unwrapCollectionKey(collections.find((c) => c.id === folderId)!.encryptedKey!, staff.protectedPrivateKey, staff.vaultKey)
    const edit = await req('PUT', `vault/ciphers/${itemId}`, { data: await encryptJson({ name: 'tampered' }, key) }, staff.token)
    expect(edit.status).toBe(403)
  })

  it('an outsider sees nothing', async () => {
    const { ciphers } = await ok<Sync>('GET', 'vault/sync', undefined, outsider.token)
    expect(ciphers.some((c) => c.id === itemId)).toBe(false)
    expect((await req('GET', `vault/ciphers/${itemId}`, undefined, outsider.token)).status).toBe(404)
  })

  it('removal + re-key: the owner rotates; the removed person’s old key opens nothing new', async () => {
    // Keep the staff member's OLD key, as a removed person would have.
    const before = await ok<Collections>('GET', 'collections', undefined, staff.token)
    const oldKey = await unwrapCollectionKey(before.collections.find((c) => c.id === folderId)!.encryptedKey!, staff.protectedPrivateKey, staff.vaultKey)

    const view = await ok<TeamView>('GET', 'team', undefined, owner.token)
    const member = view.team.members.find((m) => m.email === staff.email)!
    const removed = await ok<{ foldersNeedingRekey: string[] }>('DELETE', `team/members/${member.id}`, undefined, owner.token)
    expect(removed.foldersNeedingRekey).toContain(folderId)

    const { key, keys } = await rotateKeyFor([{ userId: owner.userId, publicKey: owner.publicKey }])
    const ownerSync = await ok<Sync>('GET', 'vault/sync', undefined, owner.token)
    const mine = await ok<Collections>('GET', 'collections', undefined, owner.token)
    const currentKey = await unwrapCollectionKey(mine.collections.find((c) => c.id === folderId)!.encryptedKey!, owner.protectedPrivateKey, owner.vaultKey)
    const items = ownerSync.ciphers.filter((c) => c.collectionId === folderId)
    const reEncrypted = []
    for (const c of items) {
      reEncrypted.push({ id: c.id, data: await encryptJson(await decryptJson(c.data, currentKey), key) })
    }
    await ok('POST', `collections/${folderId}/rekey`, { name: await encryptText(FOLDER, key), keys, ciphers: reEncrypted }, owner.token)

    expect(((await ok<Sync>('GET', 'vault/sync', undefined, staff.token)).ciphers).some((c) => c.id === itemId)).toBe(false)
    const after = await ok<Sync>('GET', 'vault/sync', undefined, owner.token)
    const rotated = after.ciphers.find((c) => c.id === itemId)!
    await expect(decryptJson(rotated.data, oldKey)).rejects.toThrow()
    const fresh = await ok<Collections>('GET', 'collections', undefined, owner.token)
    const newKey = await unwrapCollectionKey(fresh.collections.find((c) => c.id === folderId)!.encryptedKey!, owner.protectedPrivateKey, owner.vaultKey)
    expect((await decryptJson<CipherData>(rotated.data, newKey)).login?.password).toBe(SECRET)
  })

  it('🔴 no plaintext secret or folder name ever crossed the wire', () => {
    const all = sentBodies.join('\n')
    expect(all).not.toContain(SECRET)
    expect(all).not.toContain(FOLDER)
    expect(all).not.toContain(PASSWORD)
  })
})
