import { describe, expect, it } from 'vitest'

import { importAesKey } from './encstring'
import { randomBytes } from './encoding'
import {
  deriveSendKeys, fromBase64Url, openSend, parseLinkSecret, prepareSend, prepareSendOnly, sendLink, toBase64Url,
} from './send'
import { decryptText } from './encstring'

const vaultKey = () => importAesKey(randomBytes(32))
const SECRET_TEXT = 'HDFC netbanking: Ravi@2026!  OTP goes to 98xxxxxx12'

describe('Send crypto', () => {
  it('round-trips without a password', async () => {
    const vk = await vaultKey()
    const { body, secret } = await prepareSend({ text: SECRET_TEXT, vaultKey: vk })
    expect(body.passwordHash).toBeNull()
    expect(await openSend(body.data, parseLinkSecret(secret)!)).toBe(SECRET_TEXT)
  })

  it('nothing sent to the server contains the text, the label or the link secret', async () => {
    const vk = await vaultKey()
    const { body, secret } = await prepareSend({ text: SECRET_TEXT, label: 'Ravi bank login', password: 'tiger', vaultKey: vk })
    const wire = JSON.stringify(body)
    for (const needle of ['HDFC', 'Ravi', 'tiger', secret]) expect(wire).not.toContain(needle)
  })

  it('the sender can recover the link secret with their vault key — and only with it', async () => {
    const vk = await vaultKey()
    const { body, secret } = await prepareSend({ text: 'x', vaultKey: vk })
    expect(await decryptText(body.key, vk)).toBe(secret)
    await expect(decryptText(body.key, await vaultKey())).rejects.toThrow()
  })

  it('a password is part of the key: right password opens, wrong or missing does not', async () => {
    const vk = await vaultKey()
    const { body, secret } = await prepareSend({ text: SECRET_TEXT, password: 'tiger', vaultKey: vk })
    const s = parseLinkSecret(secret)!
    expect(await openSend(body.data, s, 'tiger')).toBe(SECRET_TEXT)
    await expect(openSend(body.data, s, 'lion')).rejects.toThrow()
    await expect(openSend(body.data, s)).rejects.toThrow()
  })

  it('the server-side password check value is stable per link and differs between links', async () => {
    const a = randomBytes(32)
    const b = randomBytes(32)
    const h1 = (await deriveSendKeys(a, 'tiger')).passwordHash
    expect((await deriveSendKeys(a, 'tiger')).passwordHash).toBe(h1)
    expect((await deriveSendKeys(b, 'tiger')).passwordHash).not.toBe(h1)
    expect(h1!.length).toBeGreaterThanOrEqual(32)  // the server's requireAuthHash minimum
  })

  it('a different link secret cannot open the text', async () => {
    const vk = await vaultKey()
    const { body } = await prepareSend({ text: SECRET_TEXT, vaultKey: vk })
    await expect(openSend(body.data, randomBytes(32))).rejects.toThrow()
  })
})

describe('Send links', () => {
  it('the secret is 43 url-safe chars and survives the round trip', () => {
    const bytes = randomBytes(32)
    const s = toBase64Url(bytes)
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Array.from(fromBase64Url(s))).toEqual(Array.from(bytes))
  })

  it('rejects truncated, padded or non-url-safe fragments (a mangled copy-paste)', () => {
    const good = toBase64Url(randomBytes(32))
    expect(parseLinkSecret('#' + good)).not.toBeNull()
    for (const bad of ['', good.slice(0, 40), good + '=', good.replace(/.$/, '+'), 'x'.repeat(44)]) {
      expect(parseLinkSecret(bad)).toBeNull()
    }
  })

  it('puts the secret in the fragment, never the path', () => {
    const url = sendLink('https://lisavault.com/', 'AbCdEfGhIjKlMnOpQrSt_-', 'SECRET')
    expect(url).toBe('https://lisavault.com/send/AbCdEfGhIjKlMnOpQrSt_-#SECRET')
    expect(new URL(url).pathname).not.toContain('SECRET')
  })
})

describe('Send-only (no vault) crypto', () => {
  it('opens with the same recipient path as a vault Send', async () => {
    const { body, secret } = await prepareSendOnly({ text: SECRET_TEXT })
    expect(await openSend(body.data, parseLinkSecret(`#${secret}`)!)).toBe(SECRET_TEXT)
    expect(body.passwordHash).toBeNull()
  })

  it('with a password: the password is in the key, and the server gets only the auth value', async () => {
    const { body, secret } = await prepareSendOnly({ text: SECRET_TEXT, password: 'tiger' })
    const linkSecret = parseLinkSecret(`#${secret}`)!
    expect(await openSend(body.data, linkSecret, 'tiger')).toBe(SECRET_TEXT)
    await expect(openSend(body.data, linkSecret, 'lion')).rejects.toThrow()
    await expect(openSend(body.data, linkSecret)).rejects.toThrow()
    expect(body.passwordHash).toBeTruthy()
    expect(body.passwordHash).not.toContain('tiger')
  })

  it('sends nothing but ciphertext and the auth value — no key, no label, no plaintext, no link secret', async () => {
    const { body, secret } = await prepareSendOnly({ text: SECRET_TEXT, password: 'tiger' })
    expect(Object.keys(body).sort()).toEqual(['data', 'passwordHash'])
    const wire = JSON.stringify(body)
    expect(wire).not.toContain(SECRET_TEXT)
    expect(wire).not.toContain(secret)
  })

  it('every link has its own secret', async () => {
    const a = await prepareSendOnly({ text: 'x' })
    const b = await prepareSendOnly({ text: 'x' })
    expect(a.secret).not.toBe(b.secret)
    expect(a.body.data).not.toBe(b.body.data)
  })
})
