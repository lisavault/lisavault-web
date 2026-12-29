/**
 * @vitest-environment jsdom
 *
 * /send — "LisaVault Send": a secret sent with only an email and an emailed code.
 *
 * Pinned here: the page exists at its route (the SPA catch-all would otherwise render the
 * landing page and look healthy), it never calls itself a vault, the link is shown with
 * the "only once" warning, the Send-only token is never attached to the vault's API
 * client, and an address that already has a vault is sent to sign in instead.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'
import { sendOnlyApi, sendOnlySession, type SendOnlyAccount } from '@/lib/api/send-only'

const account = (over: Partial<SendOnlyAccount> = {}): SendOnlyAccount => ({
  email: 'asha@example.com', sendsLeftToday: 5, dailyLimit: 5, nextSendAt: null, maxExpiryHours: 168, ...over,
})

const at = (path: string) => {
  window.history.pushState({}, '', path)
  render(<App />)
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  window.history.pushState({}, '', '/')
})

const heading = () => screen.getByRole('heading', { level: 1, name: /send a password safely/i })

describe('/send', () => {
  it('is a real page, with the site navigation, and asks for an email first', async () => {
    at('/send')
    await waitFor(() => expect(heading()).toBeInTheDocument())
    expect(await screen.findByRole('button', { name: /email me a code/i })).toBeInTheDocument()
    expect(document.querySelectorAll('h1')).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: /pricing/i }).length).toBeGreaterThan(0)
  })

  it('says plainly that this is not a vault', async () => {
    at('/send')
    await screen.findByRole('button', { name: /email me a code/i })
    expect(document.body.textContent).toMatch(/not a .*vault — a vault always needs a master password/i)
  })

  it('email → code → compose, and the session is kept apart from the vault session', async () => {
    const start = vi.spyOn(sendOnlyApi, 'start').mockResolvedValue({ sent: true })
    vi.spyOn(sendOnlyApi, 'verify').mockResolvedValue({ token: 'send-token', account: account() })
    vi.spyOn(sendOnlyApi, 'me').mockResolvedValue({ account: account() })
    vi.spyOn(sendOnlyApi, 'list').mockResolvedValue({ sends: [] })

    at('/send')
    await waitFor(() => expect(heading()).toBeInTheDocument())
    fireEvent.change(await screen.findByPlaceholderText('you@example.com'), { target: { value: 'asha@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /email me a code/i }))
    await waitFor(() => expect(screen.getByLabelText(/6-digit verification code/i)).toBeInTheDocument())
    expect(start).toHaveBeenCalledWith('asha@example.com')

    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), { target: { value: '246810' } })
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /create secure link/i })).toBeInTheDocument())

    expect(document.body.textContent).toMatch(/5 of 5 links left today/)
    expect(sendOnlySession.get()).toBe('send-token')
    // The vault client's refresh token key must be untouched by a Send-only sign-in.
    expect(localStorage.getItem('bitsaver.rt')).toBeNull()
  })

  it('creates a link, shows it with the "only once" warning, and sends no plaintext', async () => {
    sendOnlySession.set('send-token')
    vi.spyOn(sendOnlyApi, 'me').mockResolvedValue({ account: account() })
    vi.spyOn(sendOnlyApi, 'list').mockResolvedValue({ sends: [] })
    const create = vi.spyOn(sendOnlyApi, 'create').mockResolvedValue({
      send: {
        id: 's1', accessId: 'A'.repeat(22), hasPassword: false, maxViews: 1, viewCount: 0, viewsLeft: 1,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(), createdAt: new Date().toISOString(),
      },
      account: account({ sendsLeftToday: 4 }),
    })

    at('/send')
    await waitFor(() => expect(screen.getByRole('button', { name: /create secure link/i })).toBeInTheDocument())
    fireEvent.change(screen.getByPlaceholderText(/paste the password/i), { target: { value: 'wifi: hunter2-secret' } })
    fireEvent.click(screen.getByRole('button', { name: /create secure link/i }))

    const link = (await screen.findByLabelText('Secure link')) as HTMLInputElement
    expect(link.value).toMatch(new RegExp(`/send/${'A'.repeat(22)}#[A-Za-z0-9_-]{43}$`))
    expect(document.body.textContent).toMatch(/shown only once/i)

    const [token, body] = create.mock.calls[0]
    expect(token).toBe('send-token')
    expect(JSON.stringify(body)).not.toContain('hunter2')
    expect(body.data).toMatch(/^v1\./)
    // The key is in the link only — never in what went to the server.
    expect(JSON.stringify(body)).not.toContain(link.value.split('#')[1])
  })

  it('when the day’s five are used, offers the vault instead of the form', async () => {
    sendOnlySession.set('send-token')
    const next = new Date(Date.now() + 3 * 3_600_000).toISOString()
    vi.spyOn(sendOnlyApi, 'me').mockResolvedValue({ account: account({ sendsLeftToday: 0, nextSendAt: next }) })
    vi.spyOn(sendOnlyApi, 'list').mockResolvedValue({ sends: [] })

    at('/send')
    await waitFor(() => expect(document.body.textContent).toMatch(/used today’s 5 links/i))
    expect(screen.queryByRole('button', { name: /create secure link/i })).toBeNull()
    const cta = screen.getAllByRole('link', { name: /set up my free vault/i })[0]
    expect(cta.getAttribute('href')).toBe('/signup?email=asha%40example.com')
  })

  it('an address that already has a vault is sent to sign in, and gets no Send session', async () => {
    vi.spyOn(sendOnlyApi, 'start').mockResolvedValue({ sent: true })
    vi.spyOn(sendOnlyApi, 'verify').mockResolvedValue({ hasVault: true })

    at('/send')
    await waitFor(() => expect(heading()).toBeInTheDocument())
    fireEvent.change(await screen.findByPlaceholderText('you@example.com'), { target: { value: 'owner@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /email me a code/i }))
    await waitFor(() => expect(screen.getByLabelText(/6-digit verification code/i)).toBeInTheDocument())
    fireEvent.change(screen.getByLabelText(/6-digit verification code/i), { target: { value: '246810' } })
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))

    await waitFor(() => expect(document.body.textContent).toMatch(/you already have a vault/i))
    expect(sendOnlySession.get()).toBeNull()
  })

  it('a session the server no longer accepts drops back to the email step', async () => {
    sendOnlySession.set('dead-token')
    const { ApiError } = await import('@/lib/api/client')
    vi.spyOn(sendOnlyApi, 'me').mockRejectedValue(new ApiError('Please sign in again.', 401))
    vi.spyOn(sendOnlyApi, 'list').mockRejectedValue(new ApiError('Please sign in again.', 401))

    at('/send')
    await waitFor(() => expect(screen.getByRole('button', { name: /email me a code/i })).toBeInTheDocument())
    expect(sendOnlySession.get()).toBeNull()
  })
})
