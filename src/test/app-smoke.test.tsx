/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'

/**
 * Render smoke tests.
 *
 * These exist because of a real incident: `useEffect(() => window.scrollTo(0, 0), […])`
 * in ScrollToTop implicitly returned whatever scrollTo returned, and React treats an
 * effect's return value as its cleanup function. In a stock browser scrollTo returns
 * undefined so it looked fine — but with anything patching scrollTo (a smooth-scroll
 * extension returning a Promise is the usual culprit) React tried to call the return
 * value on unmount, threw "destroy is not a function", unmounted the tree, and left a
 * blank white page.
 *
 * A build passing tells you nothing about that class of bug. These tests mount the real
 * app and assert something is actually on the screen.
 */

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('app renders', () => {
  it('mounts and shows the landing page', async () => {
    render(<App />)

    // Lazy-loaded route, so wait for the chunk.
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })

    // Something real is on screen, not an empty shell. Deliberately checks copy from
    // three different sections, so a page that renders only its header still fails.
    expect(document.body.textContent).toMatch(/encryption you can audit/i)
    expect(document.body.textContent).toMatch(/what you get free, versus what they charge for/i)
    expect(screen.getAllByText(/create your vault/i).length).toBeGreaterThan(0)
  })

  it('survives a window.scrollTo that returns a Promise (the original crash)', async () => {
    // Exactly what a smooth-scroll extension or polyfill does. Before the fix this
    // reproduced "TypeError: destroy is not a function" and blanked the page.
    vi.stubGlobal(
      'scrollTo',
      vi.fn(() => Promise.resolve()),
    )

    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    render(<App />)

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })

    // The page is alive, and React did not complain about a bad effect return value.
    const complaints = consoleError.mock.calls
      .flat()
      .map(String)
      .filter((message) => /must not return anything besides a function|destroy is not a function/i.test(message))

    expect(complaints).toEqual([])
    consoleError.mockRestore()
  })

  it('does not render the error boundary in the happy path', async () => {
    render(<App />)
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })
    expect(screen.queryByText(/something went wrong/i)).not.toBeInTheDocument()
  })
})

describe('the pre-React boot loader', () => {
  /**
   * `index.html` paints a loader before the bundle exists, as an overlay OUTSIDE #root.
   * Outside, because inside it would be replaced by React's first render — which just
   * reveals the Suspense fallback and then the route guard's loader underneath, the
   * three-loaders-in-a-row a user reported. Overlaying means React has to take it down,
   * and if that ever stops happening the app is permanently hidden behind a spinner.
   */
  const mountBootOverlay = () => {
    const boot = document.createElement('div')
    boot.id = 'boot'
    document.body.appendChild(boot)
    return boot
  }

  it('is removed once the session has resolved', async () => {
    const boot = mountBootOverlay()
    expect(document.getElementById('boot')).toBe(boot)

    render(<App />)

    await waitFor(() => {
      expect(document.getElementById('boot')).toBeNull()
    })
  })

  it('does not leave an invisible overlay swallowing clicks', async () => {
    mountBootOverlay()
    render(<App />)

    // Faded first, then removed — a `display: none` left behind would still cover the
    // page for pointer events, so the element must actually be gone.
    await waitFor(() => {
      expect(document.querySelector('#boot')).toBeNull()
    })
  })

  it('mounts fine when there is no overlay to remove', async () => {
    // Tests, storybook, and any host that renders <App /> without index.html.
    expect(document.getElementById('boot')).toBeNull()
    render(<App />)
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })
  })
})
