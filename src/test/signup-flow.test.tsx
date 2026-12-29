/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { App } from '@/App'
import { useSessionStore } from '@/stores/session'

/**
 * The signup flow, end to end in the browser, with the API stubbed.
 *
 * This is the highest-stakes screen in the product: it is the only moment a user is
 * ever shown their Recovery Kit. If anything goes wrong between "create vault" and that
 * screen rendering, the account exists with **no recovery path at all** — the single
 * worst outcome a zero-knowledge design has.
 *
 * The crypto here is real (Node's WebCrypto via the setup file); only the network is
 * faked, so key generation, wrapping and the Recovery Kit are genuinely exercised.
 */

const KDF = { type: 'argon2id' as const, iterations: 1, memory: 16384, parallelism: 1 }

const profile = {
  id: 'u1',
  email: 'aditi@example.in',
  name: '',
  emailVerified: true,
  masterPasswordHint: '',
  kdf: KDF,
  plan: { tier: 'free' as const, status: 'active', currentPeriodEnd: null },
  twoFactorEnabled: false,
  hasRecoveryKit: true,
  prefs: {
    theme: 'system' as const,
    autoLockMinutes: 15,
    lockOnHide: false,
    clipboardClearSeconds: 30,
    showBreachWarnings: true,
  },
  createdAt: new Date().toISOString(),
  revisionDate: new Date().toISOString(),
}

function stubApi() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })

    if (url.includes('auth/register/start')) return json({ sent: true, emailDelivery: 'ok' })
    if (url.includes('auth/register/verify')) return json({ registrationToken: 'reg-token' })
    if (url.includes('auth/register/complete')) {
      return json({
        accessToken: 'access',
        refreshToken: 'refresh',
        profile,
        keys: { protectedSymmetricKey: 'v1.aaaa.bbbb', protectedPrivateKey: null, publicKey: null },
      })
    }
    // Anything the redirected-to vault might call.
    if (url.includes('vault/sync')) {
      return json({ profile, folders: [], ciphers: [], syncedAt: new Date().toISOString(), delta: false })
    }
    if (url.includes('account/profile')) return json({ profile, keys: { protectedSymmetricKey: 'v1.aaaa.bbbb', protectedPrivateKey: null, publicKey: null } })
    return json({})
  })
}

beforeEach(() => {
  window.history.pushState({}, '', '/signup')
  vi.stubGlobal('fetch', stubApi())
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('signup', () => {
  it('reaches the Recovery Kit screen and shows the code', async () => {
    const user = userEvent.setup()
    render(<App />)

    // step 1 — email
    const email = await screen.findByLabelText(/^email$/i)
    await user.type(email, 'aditi@example.in')
    await user.click(screen.getByRole('button', { name: /continue/i }))

    // step 2 — emailed code
    const code = await screen.findByLabelText(/verification code/i)
    await user.type(code, '123456')
    await user.click(screen.getByRole('button', { name: /verify email/i }))

    // step 3 — master password (real Argon2id + key generation runs here)
    const master = await screen.findByLabelText(/^master password$/i)
    await user.type(master, 'correct horse battery staple 42')
    await user.type(
      screen.getByLabelText(/confirm master password/i),
      'correct horse battery staple 42',
    )
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /create vault/i }))

    // step 4 — THE critical assertion. The account now exists; if this screen never
    // renders, the user has an unrecoverable vault.
    await waitFor(
      () => {
        expect(screen.getByText(/your recovery code/i)).toBeInTheDocument()
      },
      { timeout: 20000 },
    )

    // A real, well-formed kit — not a placeholder.
    expect(document.body.textContent).toMatch(/BS1/)

    // And we must NOT have been bounced into the vault before showing it.
    expect(window.location.pathname).toBe('/signup')
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  }, 30000)

  /**
   * Continues past the kit into the vault itself — the screen a user spends all their
   * time on, and the one the signup test above stops just short of.
   */
  it('opens the vault without crashing', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.type(await screen.findByLabelText(/^email$/i), 'aditi@example.in')
    await user.click(screen.getByRole('button', { name: /continue/i }))
    await user.type(await screen.findByLabelText(/verification code/i), '123456')
    await user.click(screen.getByRole('button', { name: /verify email/i }))
    await user.type(await screen.findByLabelText(/^master password$/i), 'correct horse battery staple 42')
    await user.type(screen.getByLabelText(/confirm master password/i), 'correct horse battery staple 42')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /create vault/i }))

    await waitFor(() => expect(screen.getByText(/your recovery code/i)).toBeInTheDocument(), {
      timeout: 20000,
    })

    // Acknowledge the kit, then go in.
    await user.click(screen.getByRole('checkbox', { name: /saved my recovery kit/i }))
    await user.click(screen.getByRole('button', { name: /open my vault/i }))

    await waitFor(
      () => {
        expect(window.location.pathname).toBe('/vault')
      },
      { timeout: 10000 },
    )

    // The vault shell must actually render — not the error boundary.
    await waitFor(
      () => {
        expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
        // The list heading, not the filter panel's "All items" row, which says the same words.
        expect(screen.getByRole('heading', { level: 1, name: /all items/i })).toBeInTheDocument()
      },
      { timeout: 15000 },
    )

    // ── and every Tools route from the sidebar ──────────────────
    // Each is a separate lazy chunk. The generator in particular is the only page
    // using Radix Slider and Tabs, so it can break while the others are fine — which
    // is exactly what happened once.
    const tools: [RegExp, string, RegExp][] = [
      [/^generator$/i, '/vault/generator', /passphrase/i],
      [/^security$/i, '/vault/security', /security/i],
      [/^authenticator$/i, '/vault/authenticator', /authenticator/i],
    ]

    for (const [linkName, path, expected] of tools) {
      await user.click(screen.getByRole('link', { name: linkName }))
      await waitFor(
        () => {
          expect(window.location.pathname).toBe(path)
          expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
          expect(document.body.textContent).toMatch(expected)
        },
        { timeout: 10000 },
      )
    }

    // ── the sidebar's Vault link brings you back from a tool route ──
    // Filters used to live in the sidebar and had to navigate back to /vault themselves
    // (calling setSearchParams from /vault/authenticator produced
    // `/vault/authenticator?type=1` and did nothing). They now live on the vault page,
    // so the sidebar only has to get you there.
    await user.click(screen.getByRole('link', { name: /^vault/i }))
    await waitFor(() => expect(window.location.pathname).toBe('/vault'), { timeout: 10000 })

    // ── item filters set the URL on the vault page ──────────────
    // WHAT (type/folder/favourites/trash) is mutually exclusive. The vault dimension
    // (`collection`) only appears with a shared collection; inVault() is unit-tested.
    await user.click(await screen.findByRole('button', { name: /^logins/i }))
    await waitFor(() => expect(window.location.search).toBe('?type=1'))

    await user.click(screen.getByRole('button', { name: /^trash/i }))
    await waitFor(() => {
      expect(window.location.pathname).toBe('/vault')
      expect(window.location.search).toBe('?filter=trash')
    })
  }, 60000)
})

/**
 * Signing up with an intent to buy.
 *
 * The pricing page sends signed-out visitors to `/signup?next=/vault/settings/billing`
 * when they click Subscribe. If signup ignores that — as it did, navigating to a
 * hardcoded `/vault` — somebody who has just decided to pay finishes four steps and
 * lands in an empty vault with no idea what became of the thing they clicked. That is
 * the most expensive possible place to drop a user.
 */
describe('signup carries a purchase intent through', () => {
  /**
   * The session store is module-scoped, so the test above — which signs in and opens
   * the vault — leaves it signed in. `<RedirectIfSignedIn>` then bounces /signup
   * straight to /vault and these tests never see step 1. Reset it explicitly rather
   * than depending on file order.
   */
  beforeEach(async () => {
    await useSessionStore.getState().signOut()
  })

  const completeSignup = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByLabelText(/^email$/i), 'aditi@example.in')
    await user.click(screen.getByRole('button', { name: /continue/i }))
    await user.type(await screen.findByLabelText(/verification code/i), '123456')
    await user.click(screen.getByRole('button', { name: /verify email/i }))
    await user.type(await screen.findByLabelText(/^master password$/i), 'correct horse battery staple 42')
    await user.type(screen.getByLabelText(/confirm master password/i), 'correct horse battery staple 42')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: /create vault/i }))
    await waitFor(() => expect(screen.getByText(/your recovery code/i)).toBeInTheDocument(), {
      timeout: 20000,
    })
    await user.click(screen.getByRole('checkbox', { name: /saved my recovery kit/i }))
    await user.click(screen.getByRole('button', { name: /open my vault/i }))
  }

  it('lands on billing when it was asked to', async () => {
    window.history.pushState({}, '', '/signup?next=%2Fvault%2Fsettings%2Fbilling')
    const user = userEvent.setup()
    render(<App />)
    await completeSignup(user)

    await waitFor(() => expect(window.location.pathname).toBe('/vault/settings/billing'), {
      timeout: 10000,
    })
  }, 45000)

  /**
   * An absolute URL in a query parameter must never be followed. On a password manager,
   * an attacker-chosen destination reached immediately after signup — while the user is
   * primed to type their new master password — is a credible phishing hand-off.
   */
  it('refuses an absolute URL and falls back to the vault', async () => {
    window.history.pushState({}, '', '/signup?next=https%3A%2F%2Fevil.example.com')
    const user = userEvent.setup()
    render(<App />)
    await completeSignup(user)

    await waitFor(() => expect(window.location.pathname).toBe('/vault'), { timeout: 10000 })
    expect(window.location.host).not.toContain('evil')
  }, 45000)

  it('refuses a protocol-relative URL, which is the same trick with fewer characters', async () => {
    window.history.pushState({}, '', '/signup?next=%2F%2Fevil.example.com')
    const user = userEvent.setup()
    render(<App />)
    await completeSignup(user)

    await waitFor(() => expect(window.location.pathname).toBe('/vault'), { timeout: 10000 })
  }, 45000)
})
