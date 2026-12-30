/**
 * @vitest-environment jsdom
 *
 * /security tells visitors they can check us themselves with LisaVault Proof. The link
 * must be real and safe, and the page must load nothing from GitHub — a status-badge
 * image would make every visitor's browser contact a third party, which the vault avoids.
 * Also pins two claims that were stale on this page until 2026-12-14.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'
import { env } from '@/config/env'

afterEach(() => {
  cleanup()
  window.history.pushState({}, '', '/')
})

async function openSecurityPage() {
  window.history.pushState({}, '', '/security')
  render(<App />)
  await waitFor(() => expect(screen.getByRole('heading', { name: /don't take our word for it/i })).toBeInTheDocument())
}

describe('/security — outside-in proof', () => {
  it('links to the public runs and the code, opening safely in a new tab', async () => {
    await openSecurityPage()
    for (const [name, href] of [[/see today's result/i, env.proofRunsUrl], [/read the code/i, env.proofRepoUrl]] as const) {
      const link = screen.getByRole('link', { name })
      expect(link).toHaveAttribute('href', href)
      expect(link.getAttribute('rel')).toMatch(/noopener/)
      expect(link.getAttribute('rel')).toMatch(/noreferrer/)
    }
    expect(env.proofRepoUrl).toBe('https://github.com/lisavault/lisavault-proof')
  })

  it('loads no image from GitHub (or anywhere off-site)', async () => {
    await openSecurityPage()
    const offSite = [...document.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '').filter((s) => /^https?:/.test(s))
    expect(offSite).toEqual([])
  })

  it('says what Proof cannot prove', async () => {
    await openSecurityPage()
    expect(document.body.textContent).toMatch(/does not replace an independent audit/i)
  })

  it('links to every open-source app and the encryption code, safely', async () => {
    await openSecurityPage()
    for (const href of [
      'https://github.com/lisavault/lisavault-web',
      'https://github.com/lisavault/lisavault-extension',
      'https://github.com/lisavault/lisavault-android',
      'https://github.com/lisavault/lisavault-crypto',
    ]) {
      const link = document.querySelector(`a[href="${href}"]`)
      expect(link, href).not.toBeNull()
      expect(link!.getAttribute('rel')).toMatch(/noopener/)
      expect(link!.getAttribute('target')).toBe('_blank')
    }
    expect(document.body.textContent).toMatch(/Every LisaVault app is open source under GPL-3.0/)
    expect(document.body.textContent).toMatch(/iPhone app’s code will be published when it is released/)
    // Say what is open (the apps) — never a sentence about the server's source.
    expect(document.body.textContent).not.toMatch(/server (is|are) not (open|published)/i)
    expect(document.body.textContent).not.toMatch(/Client not yet open-source/i)
  })

  it('no longer carries the two stale claims', async () => {
    await openSecurityPage()
    expect(document.body.textContent).not.toMatch(/No browser extension or mobile apps/i)
    expect(document.body.textContent).not.toMatch(/PBKDF2-SHA256 @ 600,000 as fallback/i)
  })
})
