/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'

/**
 * Console render smoke tests.
 *
 * Same reasoning as app-smoke.test.tsx: a passing build and a clean `tsc -b` say nothing
 * about whether anything reached the screen. The console is lazily loaded behind a route
 * guard and a four-step sign-in, which is exactly the shape that can typecheck perfectly
 * and render a blank page.
 *
 * They also pin the guard itself: without a session, /admin must land on the sign-in
 * screen and must NOT have called a single data endpoint on the way.
 */

// BrowserRouter reads the current entry from history, so pushState is all it takes.
// Replacing window.location wholesale deadlocks jsdom instead.
const visit = (path: string) => window.history.pushState({}, '', path)

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

describe('the admin console', () => {
  it('renders the sign-in screen at /admin/login', async () => {
    visit('/admin/login')
    render(<App />)

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: /operations console/i })).toBeInTheDocument()
      },
      // The console is a lazily-imported chunk behind a route guard. waitFor's 1s
      // default is enough on an idle machine and not enough on a busy one, which is
      // exactly the shape of a test that goes red once a week and gets ignored.
      { timeout: 5000 },
    )

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument()
    // The honest line about what the console can see is part of the screen, not a doc.
    expect(document.body.textContent).toMatch(/never anyone’s vault/i)
  })

  it('redirects an unauthenticated visitor away from the dashboard, touching no data endpoint', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      void input
      return new Response('{}', { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)

    visit('/admin')
    render(<App />)

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { name: /operations console/i })).toBeInTheDocument()
      },
      // The console is a lazily-imported chunk behind a route guard. waitFor's 1s
      // default is enough on an idle machine and not enough on a busy one, which is
      // exactly the shape of a test that goes red once a week and gets ignored.
      { timeout: 5000 },
    )

    // With no stored console refresh token the guard resolves locally — no request is
    // made, and certainly not one to an analytics route.
    const adminCalls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.includes('/admin/analytics') || url.includes('/admin/users'))
    expect(adminCalls).toEqual([])
  })
})
